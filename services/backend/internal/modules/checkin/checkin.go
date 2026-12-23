// Package checkin implements Tekron ticket-scan QR check-in, manual lookup, undo, and swag claims.
package checkin

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
)

const stepSeconds = 30

// ComputeTicketToken computes a 30-second rotating HMAC-SHA256 token for a registration.
func ComputeTicketToken(secret string, regID uuid.UUID, at time.Time) string {
	step := at.UTC().Unix() / stepSeconds
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(regID.String()))
	mac.Write([]byte(":"))
	mac.Write([]byte(strconv.FormatInt(step, 10)))
	sum := mac.Sum(nil)
	return regID.String() + "." + hex.EncodeToString(sum[:16])
}

// VerifyTicketToken verifies a rotating ticket token within +/- 2 steps (~60s).
// Empty or whitespace-only secrets are strictly rejected to prevent forged HMACs.
func VerifyTicketToken(secret string, regID uuid.UUID, token string, now time.Time) bool {
	if strings.TrimSpace(secret) == "" {
		return false
	}
	parts := strings.SplitN(strings.TrimSpace(token), ".", 2)
	if len(parts) != 2 || parts[0] != regID.String() {
		return false
	}
	provided, err := hex.DecodeString(parts[1])
	if err != nil || len(provided) != 16 {
		return false
	}
	curStep := now.UTC().Unix() / stepSeconds
	for delta := int64(-2); delta <= 2; delta++ {
		mac := hmac.New(sha256.New, []byte(secret))
		mac.Write([]byte(regID.String()))
		mac.Write([]byte(":"))
		mac.Write([]byte(strconv.FormatInt(curStep+delta, 10)))
		expected := mac.Sum(nil)[:16]
		if hmac.Equal(provided, expected) {
			return true
		}
	}
	return false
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
	var secret, code, status string
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var ownerID uuid.UUID
		if qErr := tx.QueryRow(ctx, `
			SELECT user_id, COALESCE(ticket_secret, ''), COALESCE(ticket_code, ''), registration_status::text
			FROM event_registrations WHERE id = $1 AND deleted_at IS NULL
		`, regID).Scan(&ownerID, &secret, &code, &status); qErr != nil {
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
	w.Header().Set("Cache-Control", "private, no-store")
	if r.URL.Query().Get("format") == "qr" {
		if strings.TrimSpace(secret) == "" {
			httputil.HandleError(w, httputil.Conflict("TICKET_UNAVAILABLE", "Ticket unavailable"))
			return
		}
		now := time.Now().UTC()
		httputil.WriteJSON(w, http.StatusOK, struct {
			Token       string `json:"token"`
			RefreshInMS int64  `json:"refreshInMs"`
		}{ComputeTicketToken(secret, regID, now), stepSeconds*1000 - now.UnixMilli()%(stepSeconds*1000)})
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"registrationId": regID,
		"ticketSecret":   secret,
		"ticketCode":     code,
		"serverTime":     time.Now().UTC(),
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

	var targetRegID uuid.UUID
	if method == "QR" {
		parts := strings.SplitN(strings.TrimSpace(body.Token), ".", 2)
		if len(parts) != 2 {
			httputil.HandleError(w, httputil.BadRequest("Invalid QR token"))
			return
		}
		parsed, pErr := uuid.Parse(parts[0])
		if pErr != nil {
			httputil.HandleError(w, httputil.BadRequest("Invalid QR registration ID"))
			return
		}
		targetRegID = parsed
	} else {
		parsed, pErr := uuid.Parse(body.RegistrationID)
		if pErr != nil {
			httputil.HandleError(w, httputil.BadRequest("Valid registrationId is required for manual check-in"))
			return
		}
		targetRegID = parsed
	}

	ctx := r.Context()
	var resp map[string]any
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if pErr := requireGate(ctx, tx, eventID, "scan"); pErr != nil {
			return pErr
		}

		var participantID uuid.UUID
		var regStatus, secret, fullName, orgName string
		var teamName pgtype.Text
		var startTime, endTime time.Time
		if qErr := tx.QueryRow(ctx, "SELECT * FROM public.tekron_gate_ticket($1,$2)", eventID, targetRegID).Scan(&participantID, &regStatus, &secret, &fullName, &orgName, &teamName, &startTime, &endTime); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("NOT_REGISTERED")
			}
			return qErr
		}

		if participantID == actorID {
			return httputil.Forbidden("SELF_CHECK_IN: Another volunteer must check you in")
		}
		if regStatus != "REGISTERED" {
			return httputil.Conflict("TICKET_NOT_CONFIRMED", fmt.Sprintf("Registration status is %s", regStatus))
		}
		now := time.Now().UTC()
		if now.Before(startTime.Add(-1*time.Hour)) || !now.Before(endTime) {
			return httputil.Conflict("OUTSIDE_WINDOW", "Check-in window is not active")
		}
		if method == "QR" && !VerifyTicketToken(secret, targetRegID, body.Token, now) {
			return httputil.Conflict("EXPIRED_TICKET", "QR code expired; ask participant to refresh")
		}

		var ci sqlc.CreateCheckInRow
		err := tx.QueryRow(ctx, `SELECT id,server_time FROM public.tekron_gate_admit($1,$2,$3,$4,$5)`, eventID, targetRegID, method, body.DeviceID, body.Note).Scan(&ci.ID, &ci.ServerTime)
		if errors.Is(err, pgx.ErrNoRows) {
			return httputil.Conflict("ALREADY_CHECKED_IN", "Already checked in or no longer eligible")
		}
		if err != nil {
			return fmt.Errorf("record check-in: %w", err)
		}

		resp = map[string]any{
			"checkInId":    ci.ID,
			"name":         fullName,
			"organisation": orgName,
			"teamName":     teamName,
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
