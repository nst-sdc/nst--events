// Package checkin implements Tekron static ticket-token QR check-in, manual lookup, undo, and swag claims.
package checkin

import (
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/notifications"
)

const alreadyCheckedInMsg = "Already Checked In."

var staticTicketTokenPattern = regexp.MustCompile(`^[a-z0-9]{32,64}$`)

// IsValidTicketToken reports whether token matches the opaque static ticket token format.
// It rejects empty strings, whitespace, legacy rotating "uuid.hmac" tokens, and values with PII.
func IsValidTicketToken(token string) bool {
	return staticTicketTokenPattern.MatchString(strings.TrimSpace(token))
}

// Handler serves /v1/me/tickets/{regId}/secret, /v1/events/{id}/check-ins*, and /v1/check-ins/{id}.
type Handler struct {
	pool *database.AppPool
}

// NewHandler constructs a checkin Handler.
func NewHandler(pool *database.AppPool) *Handler {
	return &Handler{pool: pool}
}

// MountRoutes mounts Tekron check-in endpoints under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	r.With(authn).Get("/me/tickets/{regId}/secret", h.getTicketSecret)
	r.With(authn).Post("/events/{id}/check-ins", h.performCheckIn)
	r.With(authn).Get("/events/{id}/check-ins/search", h.manualSearch)
	r.With(authn).Get("/events/{id}/check-ins/backup.csv", h.exportBackupCSV)
	r.With(authn).Get("/events/{id}/check-in-stats", h.getStats)
	r.With(authn).Post("/events/{id}/swag-claim", h.claimSwag)
	r.With(authn).Delete("/check-ins/{id}", h.undoCheckIn)
}

func requireGate(ctx context.Context, tx pgx.Tx, eventID uuid.UUID, operation string) error {
	var allowed bool
	if err := tx.QueryRow(ctx, "SELECT public.tekron_gate_allowed($1,$2)", eventID, operation).Scan(&allowed); err != nil {
		return err
	}
	if !allowed {
		return httputil.Forbidden("Staff permission required for this event")
	}
	return nil
}

func (h *Handler) getTicketSecret(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	regID, err := httputil.ParseUUIDParam(r, "regId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var token, code, status string
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var ownerID uuid.UUID
		if qErr := tx.QueryRow(ctx, `
			SELECT user_id, COALESCE(ticket_token, ''), COALESCE(ticket_code, ''), registration_status::text
			FROM event_registrations WHERE id = $1 AND deleted_at IS NULL
		`, regID).Scan(&ownerID, &token, &code, &status); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Ticket not found")
			}
			return qErr
		}
		if ownerID != uid {
			return httputil.Forbidden("Cannot view another user's ticket")
		}
		if status != "REGISTERED" {
			return httputil.Conflict("TICKET_NOT_CONFIRMED", "Registration is not confirmed")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if !IsValidTicketToken(token) {
		httputil.HandleError(w, httputil.Conflict("TICKET_UNAVAILABLE", "Ticket unavailable"))
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httputil.WriteJSON(w, http.StatusOK, struct {
		RegistrationID uuid.UUID `json:"registrationId"`
		Token          string    `json:"token"`
		TicketCode     string    `json:"ticketCode"`
		ServerTime     time.Time `json:"serverTime"`
	}{
		RegistrationID: regID,
		Token:          token,
		TicketCode:     code,
		ServerTime:     time.Now().UTC(),
	})
}

func (h *Handler) performCheckIn(w http.ResponseWriter, r *http.Request) {
	actorID, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Method         string  `json:"method"` // "QR" or "MANUAL"
		Token          string  `json:"token"`
		RegistrationID string  `json:"registrationId"`
		Note           *string `json:"note"`
		DeviceID       *string `json:"deviceId"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	method := strings.ToUpper(strings.TrimSpace(body.Method))
	if method != "QR" && method != "MANUAL" {
		httputil.HandleError(w, httputil.BadRequest("method must be QR or MANUAL"))
		return
	}

	var qrToken string
	var manualRegID uuid.UUID
	if method == "QR" {
		qrToken = strings.TrimSpace(body.Token)
		if !IsValidTicketToken(qrToken) {
			httputil.HandleError(w, httputil.BadRequest("Invalid QR token"))
			return
		}
	} else {
		parsed, pErr := uuid.Parse(body.RegistrationID)
		if pErr != nil {
			httputil.HandleError(w, httputil.BadRequest("Valid registrationId is required for manual check-in"))
			return
		}
		manualRegID = parsed
	}

	ctx := r.Context()
	var resp map[string]any
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if pErr := requireGate(ctx, tx, eventID, "scan"); pErr != nil {
			return pErr
		}

		var targetRegID, participantID uuid.UUID
		var regStatus, fullName, orgName string
		var photoURL, teamName pgtype.Text
		var startTime, endTime time.Time
		var checkedInAt pgtype.Timestamptz

		if method == "QR" {
			var wrongEvent bool
			var nullableReg, nullableParticipant pgtype.UUID
			var nullableStart, nullableEnd pgtype.Timestamptz
			if qErr := tx.QueryRow(ctx, "SELECT * FROM public.tekron_gate_ticket_by_token($1,$2)", eventID, qrToken).Scan(
				&nullableReg, &nullableParticipant, &regStatus, &fullName, &photoURL, &orgName, &teamName, &nullableStart, &nullableEnd, &checkedInAt, &wrongEvent,
			); qErr != nil {
				if errors.Is(qErr, pgx.ErrNoRows) {
					return httputil.NotFound("NOT_REGISTERED")
				}
				return qErr
			}
			if wrongEvent {
				return httputil.Conflict("WRONG_EVENT", "This ticket belongs to a different event.")
			}
			if !nullableReg.Valid || !nullableParticipant.Valid || !nullableStart.Valid || !nullableEnd.Valid {
				return httputil.NotFound("NOT_REGISTERED")
			}
			targetRegID = uuid.UUID(nullableReg.Bytes)
			participantID = uuid.UUID(nullableParticipant.Bytes)
			startTime = nullableStart.Time
			endTime = nullableEnd.Time
		} else {
			targetRegID = manualRegID
			var unusedSecret string
			if qErr := tx.QueryRow(ctx, "SELECT * FROM public.tekron_gate_ticket($1,$2)", eventID, targetRegID).Scan(
				&participantID, &regStatus, &unusedSecret, &fullName, &orgName, &teamName, &startTime, &endTime,
			); qErr != nil {
				if errors.Is(qErr, pgx.ErrNoRows) {
					return httputil.NotFound("NOT_REGISTERED")
				}
				return qErr
			}
		}

		if participantID == actorID {
			return httputil.Forbidden("SELF_CHECK_IN: Another volunteer must check you in")
		}
		if regStatus != "REGISTERED" {
			return httputil.Conflict("TICKET_NOT_CONFIRMED", fmt.Sprintf("Registration status is %s", regStatus))
		}
		if checkedInAt.Valid {
			return httputil.Conflict("ALREADY_CHECKED_IN", alreadyCheckedInMsg)
		}
		now := time.Now().UTC()
		if now.Before(startTime.Add(-1*time.Hour)) || !now.Before(endTime) {
			return httputil.Conflict("OUTSIDE_WINDOW", "Check-in window is not active")
		}

		var ci sqlc.CreateCheckInRow
		admitErr := tx.QueryRow(ctx, `SELECT id,server_time FROM public.tekron_gate_admit($1,$2,$3,$4,$5)`, eventID, targetRegID, method, body.DeviceID, body.Note).Scan(&ci.ID, &ci.ServerTime)
		if errors.Is(admitErr, pgx.ErrNoRows) {
			return httputil.Conflict("ALREADY_CHECKED_IN", alreadyCheckedInMsg)
		}
		var gateErr *pgconn.PgError
		if errors.As(admitErr, &gateErr) && gateErr.Code == "P1003" {
			return httputil.Conflict("HACKATHON_SEAT_REQUIRED", "Check campus phase and confirmed team RSVP at the participant desk")
		}
		if errors.As(admitErr, &gateErr) && gateErr.Code == "P1002" {
			return httputil.Conflict("ENTRY_RESTRICTED", "Entry restricted. Refer the participant to the event manager.")
		}
		if admitErr != nil {
			return fmt.Errorf("record check-in: %w", admitErr)
		}

		var eventTitle string
		if tErr := tx.QueryRow(ctx, `SELECT title FROM events WHERE id = $1`, eventID).Scan(&eventTitle); tErr != nil {
			eventTitle = "your event"
		}
		if nErr := notifications.Enqueue(ctx, tx, notifications.EnqueueParams{
			UserID:            participantID,
			Type:              "EVENT_CHECKED_IN",
			Title:             "Checked in successfully",
			Body:              fmt.Sprintf("Your entry for %s has been confirmed.", eventTitle),
			PreferenceGate:    "attendance_alerts",
			Priority:          "NORMAL",
			IdempotencyString: fmt.Sprintf("CHECKIN:%s:%s", targetRegID, ci.ID),
			Metadata: map[string]any{
				"entity_ids": map[string]any{
					"event_id":        eventID.String(),
					"registration_id": targetRegID.String(),
					"check_in_id":     ci.ID.String(),
				},
				"routing": map[string]any{
					"fallback": "/tekron/me",
				},
			},
		}); nErr != nil {
			return fmt.Errorf("enqueue check-in notification: %w", nErr)
		}

		var photo *string
		if photoURL.Valid && strings.TrimSpace(photoURL.String) != "" {
			v := strings.TrimSpace(photoURL.String)
			photo = &v
		}
		var team *string
		if teamName.Valid && strings.TrimSpace(teamName.String) != "" {
			v := strings.TrimSpace(teamName.String)
			team = &v
		}
		resp = map[string]any{
			"checkInId":    ci.ID,
			"name":         fullName,
			"photoUrl":     photo,
			"organisation": orgName,
			"teamName":     team,
			"method":       method,
			"serverTime":   ci.ServerTime,
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, resp)
}

func (h *Handler) manualSearch(w http.ResponseWriter, r *http.Request) {
	actorID, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	qStr := strings.TrimSpace(r.URL.Query().Get("q"))
	if utf8.RuneCountInString(qStr) < 2 {
		httputil.WriteJSON(w, http.StatusOK, map[string]any{"results": []any{}})
		return
	}

	ctx := r.Context()
	type searchRow struct {
		RegistrationID uuid.UUID  `json:"registrationId"`
		Name           string     `json:"name"`
		Email          string     `json:"email"`
		Organisation   string     `json:"organisation"`
		Status         string     `json:"status"`
		TicketCode     *string    `json:"ticketCode"`
		TeamName       *string    `json:"teamName"`
		CheckedInAt    *time.Time `json:"checkedInAt"`
		SwagClaimedAt  *time.Time `json:"swagClaimedAt"`
	}
	out := make([]searchRow, 0, 20)
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if pErr := requireGate(ctx, tx, eventID, "scan"); pErr != nil {
			return pErr
		}
		like := "%" + strings.NewReplacer("\\", "\\\\", "%", "\\%", "_", "\\_").Replace(qStr) + "%"
		rows, qErr := tx.Query(ctx, "SELECT * FROM public.tekron_gate_search($1,$2)", eventID, like)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var item searchRow
			if sErr := rows.Scan(&item.RegistrationID, &item.Name, &item.Email, &item.Organisation, &item.Status, &item.TicketCode, &item.TeamName, &item.CheckedInAt, &item.SwagClaimedAt); sErr != nil {
				return sErr
			}
			out = append(out, item)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

func (h *Handler) getStats(w http.ResponseWriter, r *http.Request) {
	actorID, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var stats sqlc.GetCheckInStatsRow
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if pErr := requireGate(ctx, tx, eventID, "scan"); pErr != nil {
			return pErr
		}
		return tx.QueryRow(ctx, "SELECT * FROM public.tekron_gate_stats($1)", eventID).Scan(
			&stats.ConfirmedCount, &stats.WaitlistedCount, &stats.PendingPaymentCount, &stats.CheckedInCount)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, stats)
}

func (h *Handler) claimSwag(w http.ResponseWriter, r *http.Request) {
	actorID, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		RegistrationID string `json:"registrationId"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	regID, pErr := uuid.Parse(body.RegistrationID)
	if pErr != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid registrationId is required"))
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if err := requireGate(ctx, tx, eventID, "swag"); err != nil {
			return err
		}
		var claimed bool
		if err := tx.QueryRow(ctx, "SELECT public.tekron_gate_claim($1,$2)", eventID, regID).Scan(&claimed); err != nil {
			return err
		}
		if !claimed {
			return httputil.Conflict("SWAG_ALREADY_CLAIMED", "Already claimed or not eligible. Another staff member must issue the kit after check-in.")
		}
		var participantID uuid.UUID
		var unusedStatus, unusedSecret, unusedName, unusedOrg string
		var unusedTeam pgtype.Text
		var unusedStart, unusedEnd time.Time
		if qErr := tx.QueryRow(ctx, "SELECT * FROM public.tekron_gate_ticket($1,$2)", eventID, regID).Scan(
			&participantID, &unusedStatus, &unusedSecret, &unusedName, &unusedOrg, &unusedTeam, &unusedStart, &unusedEnd,
		); qErr == nil && participantID != uuid.Nil {
			var eventTitle string
			if tErr := tx.QueryRow(ctx, `SELECT title FROM events WHERE id = $1`, eventID).Scan(&eventTitle); tErr != nil {
				eventTitle = "your event"
			}
			if nErr := notifications.Enqueue(ctx, tx, notifications.EnqueueParams{
				UserID:            participantID,
				Type:              "SWAG_CLAIMED",
				Title:             "Swag kit issued",
				Body:              fmt.Sprintf("Your swag kit for %s has been marked as claimed.", eventTitle),
				PreferenceGate:    "attendance_alerts",
				Priority:          "NORMAL",
				IdempotencyString: fmt.Sprintf("SWAG:%s:%s", eventID, regID),
				Metadata: map[string]any{
					"entity_ids": map[string]any{
						"event_id":        eventID.String(),
						"registration_id": regID.String(),
					},
					"routing": map[string]any{
						"fallback": "/tekron/me",
					},
				},
			}); nErr != nil {
				return fmt.Errorf("enqueue swag notification: %w", nErr)
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"claimed": true})
}

func (h *Handler) undoCheckIn(w http.ResponseWriter, r *http.Request) {
	actorID, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	checkInID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	reason := strings.TrimSpace(r.URL.Query().Get("reason"))
	if n := utf8.RuneCountInString(reason); n < 3 || n > 500 {
		httputil.HandleError(w, httputil.BadRequest("Undo reason must contain 3–500 characters"))
		return
	}

	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var outcome string
		if err := tx.QueryRow(ctx, "SELECT public.tekron_gate_undo($1,$2)", checkInID, reason).Scan(&outcome); err != nil {
			return fmt.Errorf("undo check-in: %w", err)
		}
		if outcome == "published" {
			return httputil.Conflict("IN_PUBLISHED_RESULTS", "Cannot undo check-in while participant is in published results")
		}
		if outcome != "undone" {
			return httputil.NotFound("Check-in record not found")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"undone": true})
}

// csvSafeCell neutralizes spreadsheet formula injection for untrusted text fields.
func csvSafeCell(s string) string {
	if s == "" {
		return ""
	}
	switch s[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + s
	default:
		return s
	}
}

func (h *Handler) exportBackupCSV(w http.ResponseWriter, r *http.Request) {
	actorID, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	type backupRow struct {
		fullName    string
		email       string
		ticketCode  string
		teamName    string
		status      string
		checkedInAt string
	}

	ctx := r.Context()
	rows := make([]backupRow, 0, 128)
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if gErr := requireGate(ctx, tx, eventID, "read"); gErr != nil {
			return gErr
		}
		qRows, qErr := tx.Query(ctx, `
			SELECT
				COALESCE(u.full_name, ''),
				COALESCE(u.email, ''),
				COALESCE(r.ticket_code, ''),
				COALESCE(t.name, ''),
				r.registration_status::text,
				COALESCE(to_char(ci.server_time AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), '')
			FROM event_registrations r
			JOIN users u ON u.id = r.user_id
			LEFT JOIN teams t ON t.id = r.team_id
			LEFT JOIN check_ins ci ON ci.event_id = r.event_id AND ci.user_id = r.user_id
			WHERE r.event_id = $1
			  AND r.deleted_at IS NULL
			  AND r.registration_status = 'REGISTERED'
			ORDER BY u.full_name ASC, u.email ASC
		`, eventID)
		if qErr != nil {
			return qErr
		}
		defer qRows.Close()
		for qRows.Next() {
			var br backupRow
			if sErr := qRows.Scan(&br.fullName, &br.email, &br.ticketCode, &br.teamName, &br.status, &br.checkedInAt); sErr != nil {
				return sErr
			}
			rows = append(rows, br)
		}
		return qRows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="checkin-backup-%s.csv"`, eventID.String()[:8]))
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)

	cw := csv.NewWriter(w)
	_ = cw.Write([]string{"full_name", "email", "ticket_code", "team_name", "registration_status", "checked_in_at"})
	for _, br := range rows {
		_ = cw.Write([]string{
			csvSafeCell(br.fullName),
			csvSafeCell(br.email),
			csvSafeCell(br.ticketCode),
			csvSafeCell(br.teamName),
			csvSafeCell(br.status),
			csvSafeCell(br.checkedInAt),
		})
	}
	cw.Flush()
}
