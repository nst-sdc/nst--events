// Package tekronreg implements Tekron solo/team registration, 6-char join codes, holds, waitlist, and clash checks.
package tekronreg

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/profile"
)

const (
	joinCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	holdDuration     = 10 * time.Minute
)

// Handler serves /v1/tekron/events/{id}/{register,teams,teams/join-by-code} and /v1/tekron/{registrations,me/registrations}.
type Handler struct {
	pool *database.AppPool
	cfg  config.Config
}

// NewHandler constructs a tekronreg Handler.
func NewHandler(pool *database.AppPool, cfg config.Config) *Handler {
	return &Handler{pool: pool, cfg: cfg}
}

// MountRoutes mounts Tekron registration, intent, and team join-code routes under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn, optAuthn func(http.Handler) http.Handler) {
	r.With(optAuthn).Post("/registration-intents", h.createRegistrationIntent)
	r.With(authn).Get("/me/registration-intents/{id}", h.getRegistrationIntent)
	r.With(authn).Post("/me/registration-intents/{id}/claim", h.claimRegistrationIntent)
	r.With(authn).Patch("/me/registration-intents/{id}", h.updateRegistrationIntent)
	r.With(authn).Post("/me/registration-intents/{id}/complete", h.completeRegistrationIntent)
	r.With(authn).Delete("/me/registration-intents/{id}", h.cancelRegistrationIntent)

	r.Route("/tekron", func(tr chi.Router) {
		tr.Use(authn)
		tr.Post("/events/{id}/register", h.registerSolo)
		tr.Post("/events/{id}/teams", h.createTeamAndRegister)
		tr.Post("/events/{id}/teams/join-by-code", h.joinTeamByCode)
		tr.Delete("/registrations/{id}", h.cancelRegistration)
		tr.Get("/me/registrations", h.listMyRegistrations)
	})
}

func generateCode(length int) (string, error) {
	b := make([]byte, length)
	maxIdx := big.NewInt(int64(len(joinCodeAlphabet)))
	for i := range b {
		n, err := rand.Int(rand.Reader, maxIdx)
		if err != nil {
			return "", err
		}
		b[i] = joinCodeAlphabet[n.Int64()]
	}
	return string(b), nil
}

func generateSecretHex(numBytes int) (string, error) {
	buf := make([]byte, numBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

type clashInfo struct {
	EventID   uuid.UUID `json:"eventId"`
	Title     string    `json:"title"`
	StartTime time.Time `json:"startTime"`
	EndTime   time.Time `json:"endTime"`
}

func (h *Handler) requireProfileAndTerms(ctx context.Context, tx pgx.Tx, userID uuid.UUID) error {
	var termsVer int
	err := tx.QueryRow(ctx, `SELECT terms_version FROM participant_profiles WHERE user_id = $1`, userID).Scan(&termsVer)
	if errors.Is(err, pgx.ErrNoRows) {
		return httputil.Conflict("PROFILE_INCOMPLETE", "Complete your participant profile before registering")
	}
	if err != nil {
		return err
	}
	if termsVer < profile.CurrentTermsVersion {
		return httputil.Conflict("TERMS_OUTDATED", "Please accept the latest terms before registering")
	}
	return nil
}

func (h *Handler) findClashes(ctx context.Context, tx pgx.Tx, userID, targetEventID uuid.UUID, start, end time.Time) ([]clashInfo, error) {
	rows, err := tx.Query(ctx, `
		SELECT e.id, e.title, e.start_time, e.end_time
		FROM event_registrations r
		JOIN events e ON e.id = r.event_id
		WHERE r.user_id = $1
		  AND r.event_id <> $2
		  AND r.deleted_at IS NULL
		  AND r.registration_status IN ('REGISTERED', 'PENDING_PAYMENT')
		  AND e.start_time < $4 AND e.end_time > $3
	`, userID, targetEventID, start, end)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	clashes := make([]clashInfo, 0, 2)
	for rows.Next() {
		var c clashInfo
		if sErr := rows.Scan(&c.EventID, &c.Title, &c.StartTime, &c.EndTime); sErr != nil {
			return nil, sErr
		}
		clashes = append(clashes, c)
	}
	return clashes, rows.Err()
}

func normalizeRegistrationType(raw string) sqlc.RegistrationType {
	upper := strings.ToUpper(strings.TrimSpace(raw))
	if upper == "SOLO" {
		return sqlc.RegistrationTypeINDIVIDUAL
	}
	return sqlc.RegistrationType(upper)
}

func (h *Handler) registerSolo(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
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
	var resp map[string]any
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		if pErr := h.requireProfileAndTerms(ctx, tx, uid); pErr != nil {
			return pErr
		}

		// Serialize per-event seat counting without requiring UPDATE privilege on events (RLS-safe).
		if _, lErr := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, eventID); lErr != nil {
			return lErr
		}
		var vis, regState, regType string
		var isPaid, waitlistEnabled bool
		var pricePaise int64
		var maxCap, maxPart pgtype.Int4
		var startTime, endTime time.Time
		if qErr := tx.QueryRow(ctx, `
			SELECT COALESCE(fest_visibility::text, 'HIDDEN'), public.tekron_effective_state(registration_state,fest_visibility,registration_start_time,registration_end_time,end_time)::text, registration_type::text,
			       is_paid, price_paise, max_capacity, max_participants, waitlist_enabled, start_time, end_time
			FROM events WHERE id = $1 AND deleted_at IS NULL
		`, eventID).Scan(&vis, &regState, &regType, &isPaid, &pricePaise, &maxCap, &maxPart, &waitlistEnabled, &startTime, &endTime); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Event not found")
			}
			return qErr
		}
		if vis != "PUBLISHED" || regState != "OPEN" || time.Now().After(endTime) {
			return httputil.Conflict("EVENT_CLOSED", "Registration is closed for this event")
		}
		if normalizeRegistrationType(regType) != sqlc.RegistrationTypeINDIVIDUAL {
			return httputil.Conflict("TEAM_EVENT_REQUIRED", "This event requires team registration")
		}
		if isPaid && h.cfg.PaymentsMode == "off" {
			return httputil.Conflict("PAYMENTS_DISABLED", "Payments opening soon")
		}

		// Return existing active registration if idempotent retry.
		var existingID uuid.UUID
		var existingStatus string
		if qErr := tx.QueryRow(ctx, `
			SELECT id, registration_status::text FROM event_registrations
			WHERE event_id = $1 AND user_id = $2 AND deleted_at IS NULL AND registration_status NOT IN ('CANCELLED', 'EXPIRED')
			LIMIT 1
		`, eventID, uid).Scan(&existingID, &existingStatus); qErr == nil {
			resp = map[string]any{"registrationId": existingID, "status": existingStatus, "duplicate": true}
			return nil
		} else if !errors.Is(qErr, pgx.ErrNoRows) {
			return fmt.Errorf("existing registration: %w", qErr)
		}

		var activeSeats int32
		if qErr := tx.QueryRow(ctx, `SELECT public.tekron_event_active_seat_count($1)`, eventID).Scan(&activeSeats); qErr != nil {
			return qErr
		}

		isFull := (maxCap.Valid && activeSeats >= maxCap.Int32) || (maxPart.Valid && activeSeats >= maxPart.Int32)
		status := "REGISTERED"
		var holdExp pgtype.Timestamptz
		var wlPos pgtype.Int4
		if isFull {
			if !waitlistEnabled {
				return httputil.Conflict("CAPACITY_FULL", "Event is full")
			}
			status = "WAITLISTED"
			var maxPos int32
			if err := tx.QueryRow(ctx, `SELECT public.tekron_event_max_waitlist_pos($1)`, eventID).Scan(&maxPos); err != nil {
				return err
			}
			wlPos = pgtype.Int4{Int32: maxPos + 1, Valid: true}
		} else if isPaid {
			status = "PENDING_PAYMENT"
			holdExp = pgtype.Timestamptz{Time: time.Now().UTC().Add(holdDuration), Valid: true}
		}

		ticketCode, cErr := generateCode(8)
		if cErr != nil {
			return cErr
		}
		ticketSecret, sErr := generateSecretHex(32)
		if sErr != nil {
			return sErr
		}
		regID := uuid.New()
		if _, iErr := tx.Exec(ctx, `
			INSERT INTO event_registrations (
				id, event_id, user_id, registration_status, price_quoted_paise, waitlist_position, hold_expires_at, ticket_code, ticket_secret
			) VALUES ($1, $2, $3, $4::"RegistrationStatus", $5, $6, $7, $8, $9)
		`, regID, eventID, uid, status, pricePaise, wlPos, holdExp, ticketCode, ticketSecret); iErr != nil {
			return iErr
		}
		if status == "REGISTERED" {
			if _, uErr := tx.Exec(ctx, `SELECT public.tekron_sync_registration_count($1)`, regID); uErr != nil {
				return uErr
			}
			emailPayload, _ := json.Marshal(map[string]any{
				"category":       "BOOKING_CONFIRMED",
				"registrationId": regID,
				"eventId":        eventID,
				"idempotencyKey": "BOOKING_CONFIRMED:" + regID.String(),
			})
			if _, jErr := tx.Exec(ctx, `INSERT INTO jobs (kind, payload, run_at) VALUES ('email.send', $1::jsonb, $2)`, string(emailPayload), time.Now().UTC()); jErr != nil {
				return jErr
			}
		}

		clashes, cErr := h.findClashes(ctx, tx, uid, eventID, startTime, endTime)
		if cErr != nil {
			return cErr
		}
		resp = map[string]any{
			"registrationId": regID,
			"status":         status,
			"ticketCode":     ticketCode,
			"holdExpiresAt":  holdExp,
			"clashes":        clashes,
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, resp)
}

func (h *Handler) createTeamAndRegister(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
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
		TeamName string `json:"teamName"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	teamName := strings.TrimSpace(body.TeamName)
	if len(teamName) < 3 || len(teamName) > 40 {
		httputil.HandleError(w, httputil.BadRequest("Team name must be between 3 and 40 characters"))
		return
	}

	ctx := r.Context()
	var resp map[string]any
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if pErr := h.requireProfileAndTerms(ctx, tx, uid); pErr != nil {
			return pErr
		}
		var vis, regState, regType string
		var isPaid bool
		var pricePaise int64
		var maxCap, maxPart pgtype.Int4
		var startTime, endTime time.Time
		if _, lErr := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, eventID); lErr != nil {
			return lErr
		}
		if qErr := tx.QueryRow(ctx, `
			SELECT COALESCE(fest_visibility::text, 'HIDDEN'), public.tekron_effective_state(registration_state,fest_visibility,registration_start_time,registration_end_time,end_time)::text, registration_type::text,
			       is_paid, price_paise, max_capacity, max_participants, start_time, end_time
			FROM events WHERE id = $1 AND deleted_at IS NULL
		`, eventID).Scan(&vis, &regState, &regType, &isPaid, &pricePaise, &maxCap, &maxPart, &startTime, &endTime); qErr != nil {
			return qErr
		}
		if vis != "PUBLISHED" || regState != "OPEN" || time.Now().After(endTime) {
			return httputil.Conflict("EVENT_CLOSED", "Registration is closed for this event")
		}
		if normalizeRegistrationType(regType) != sqlc.RegistrationTypeTEAM {
			return httputil.Conflict("INDIVIDUAL_EVENT_ONLY", "This event does not use teams")
		}
		if isPaid && h.cfg.PaymentsMode == "off" {
			return httputil.Conflict("PAYMENTS_DISABLED", "Payments opening soon")
		}

		var alreadyReg bool
		if qErr := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM event_registrations
				WHERE event_id = $1 AND user_id = $2
				  AND registration_status IN ('REGISTERED', 'PENDING_PAYMENT', 'WAITLISTED')
				  AND deleted_at IS NULL
			)
		`, eventID, uid).Scan(&alreadyReg); qErr != nil {
			return qErr
		}
		if alreadyReg {
			return httputil.Conflict("ALREADY_REGISTERED", "You are already registered for this event")
		}

		var activeTeams, activeMembers int32
		if qErr := tx.QueryRow(ctx, `SELECT public.tekron_event_active_team_count($1), public.tekron_event_active_seat_count($1)`, eventID).Scan(&activeTeams, &activeMembers); qErr != nil {
			return qErr
		}
		if (maxCap.Valid && activeTeams >= maxCap.Int32) || (maxPart.Valid && activeMembers >= maxPart.Int32) {
			return httputil.Conflict("CAPACITY_FULL", "Event team/participant capacity is full")
		}

		teamID := uuid.New()
		normName := strings.ToLower(teamName)
		var joinCode string
		var insertErr error
		for attempt := 0; attempt < 5; attempt++ {
			jc, jErr := generateCode(6)
			if jErr != nil {
				return jErr
			}
			joinCode = jc
			_, insertErr = tx.Exec(ctx, `
				INSERT INTO teams (id, event_id, name, normalized_name, leader_id, join_code, status)
				VALUES ($1, $2, $3, $4, $5, $6, 'FORMING')
			`, teamID, eventID, teamName, normName, uid, joinCode)
			if insertErr == nil {
				break
			}
			var pgErr *pgconn.PgError
			if errors.As(insertErr, &pgErr) && pgErr.Code == "23505" && strings.Contains(strings.ToLower(pgErr.ConstraintName), "join_code") {
				continue
			}
			return httputil.Conflict("TEAM_NAME_TAKEN", "Team name already exists for this event")
		}
		if insertErr != nil {
			return insertErr
		}

		status := "REGISTERED"
		var holdExp pgtype.Timestamptz
		if isPaid {
			status = "PENDING_PAYMENT"
			holdExp = pgtype.Timestamptz{Time: time.Now().UTC().Add(holdDuration), Valid: true}
		}
		ticketCode, cErr := generateCode(8)
		if cErr != nil {
			return cErr
		}
		ticketSecret, sErr := generateSecretHex(32)
		if sErr != nil {
			return sErr
		}
		regID := uuid.New()
		if _, iErr := tx.Exec(ctx, `
			INSERT INTO event_registrations (
				id, event_id, user_id, team_id, registration_status, participation_role, price_quoted_paise, hold_expires_at, ticket_code, ticket_secret
			) VALUES ($1, $2, $3, $4, $5::"RegistrationStatus", 'ATTENDEE', $6, $7, $8, $9)
		`, regID, eventID, uid, teamID, status, pricePaise, holdExp, ticketCode, ticketSecret); iErr != nil {
			return iErr
		}
		if status == "REGISTERED" {
			if _, uErr := tx.Exec(ctx, `SELECT public.tekron_sync_registration_count($1)`, regID); uErr != nil {
				return uErr
			}
			emailPayload, _ := json.Marshal(map[string]any{
				"category":       "BOOKING_CONFIRMED",
				"registrationId": regID,
				"eventId":        eventID,
				"idempotencyKey": "BOOKING_CONFIRMED:" + regID.String(),
			})
			if _, jErr := tx.Exec(ctx, `INSERT INTO jobs (kind, payload, run_at) VALUES ('email.send', $1::jsonb, $2)`, string(emailPayload), time.Now().UTC()); jErr != nil {
				return jErr
			}
		}
		clashes, cErr := h.findClashes(ctx, tx, uid, eventID, startTime, endTime)
		if cErr != nil {
			return cErr
		}
		resp = map[string]any{
			"teamId":         teamID,
			"teamName":       teamName,
			"joinCode":       joinCode,
			"registrationId": regID,
			"status":         status,
			"ticketCode":     ticketCode,
			"holdExpiresAt":  holdExp,
			"clashes":        clashes,
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, resp)
}

func (h *Handler) joinTeamByCode(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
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
		JoinCode string `json:"joinCode"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	code := strings.ToUpper(strings.TrimSpace(body.JoinCode))
	if code == "" {
		httputil.HandleError(w, httputil.BadRequest("joinCode is required"))
		return
	}

	ctx := r.Context()
	var resp map[string]any
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if pErr := h.requireProfileAndTerms(ctx, tx, uid); pErr != nil {
			return pErr
		}
		var vis, regState, regType string
		var maxPart, teamMax pgtype.Int4
		var startTime, endTime time.Time
		if _, lErr := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, eventID); lErr != nil {
			return lErr
		}
		if qErr := tx.QueryRow(ctx, `
			SELECT COALESCE(fest_visibility::text, 'HIDDEN'), public.tekron_effective_state(registration_state,fest_visibility,registration_start_time,registration_end_time,end_time)::text, registration_type::text,
			       max_participants, team_max, start_time, end_time
			FROM events WHERE id = $1 AND deleted_at IS NULL
		`, eventID).Scan(&vis, &regState, &regType, &maxPart, &teamMax, &startTime, &endTime); qErr != nil {
			return qErr
		}
		if vis != "PUBLISHED" || regState != "OPEN" || time.Now().After(endTime) {
			return httputil.Conflict("EVENT_CLOSED", "Registration is closed for this event")
		}
		if normalizeRegistrationType(regType) != sqlc.RegistrationTypeTEAM {
			return httputil.Conflict("INDIVIDUAL_EVENT_ONLY", "This event does not use teams")
		}

		var teamID uuid.UUID
		var teamName string
		if qErr := tx.QueryRow(ctx, `
			SELECT id, name FROM teams WHERE event_id = $1 AND join_code = $2 AND deleted_at IS NULL
		`, eventID, code).Scan(&teamID, &teamName); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Invalid team code")
			}
			return qErr
		}

		// Ensure leader's team registration is CONFIRMED (RLS-safe boolean helper, zero PII).
		var leaderConfirmed bool
		if qErr := tx.QueryRow(ctx, `SELECT public.tekron_team_has_confirmed_reg($1)`, teamID).Scan(&leaderConfirmed); qErr != nil {
			return qErr
		}
		if !leaderConfirmed {
			return httputil.Conflict("TEAM_PAYMENT_PENDING", "Team leader must complete payment before teammates can join")
		}

		var teamMemberCount, totalEventMembers int32
		if qErr := tx.QueryRow(ctx, `SELECT public.tekron_team_active_member_count($1)`, teamID).Scan(&teamMemberCount); qErr != nil {
			return qErr
		}
		if teamMax.Valid && teamMemberCount >= teamMax.Int32 {
			return httputil.Conflict("TEAM_FULL", "Team has reached maximum size")
		}
		if qErr := tx.QueryRow(ctx, `SELECT public.tekron_event_active_seat_count($1)`, eventID).Scan(&totalEventMembers); qErr != nil {
			return qErr
		}
		if maxPart.Valid && totalEventMembers >= maxPart.Int32 {
			return httputil.Conflict("CAPACITY_FULL", "Event participant limit reached")
		}

		ticketCode, cErr := generateCode(8)
		if cErr != nil {
			return cErr
		}
		ticketSecret, sErr := generateSecretHex(32)
		if sErr != nil {
			return sErr
		}
		regID := uuid.New()
		if _, iErr := tx.Exec(ctx, `
			INSERT INTO event_registrations (
				id, event_id, user_id, team_id, registration_status, participation_role, ticket_code, ticket_secret
			) VALUES ($1, $2, $3, $4, 'REGISTERED', 'ATTENDEE', $5, $6)
		`, regID, eventID, uid, teamID, ticketCode, ticketSecret); iErr != nil {
			return httputil.Conflict("ALREADY_REGISTERED", "You are already registered for this event")
		}
		if _, uErr := tx.Exec(ctx, `SELECT public.tekron_sync_registration_count($1)`, regID); uErr != nil {
			return uErr
		}
		emailPayload, _ := json.Marshal(map[string]any{
			"category":       "BOOKING_CONFIRMED",
			"registrationId": regID,
			"eventId":        eventID,
			"idempotencyKey": "BOOKING_CONFIRMED:" + regID.String(),
		})
		if _, jErr := tx.Exec(ctx, `INSERT INTO jobs (kind, payload, run_at) VALUES ('email.send', $1::jsonb, $2)`, string(emailPayload), time.Now().UTC()); jErr != nil {
			return jErr
		}
		clashes, cErr := h.findClashes(ctx, tx, uid, eventID, startTime, endTime)
		if cErr != nil {
			return cErr
		}
		resp = map[string]any{
			"registrationId": regID,
			"teamId":         teamID,
			"teamName":       teamName,
			"status":         "REGISTERED",
			"ticketCode":     ticketCode,
			"clashes":        clashes,
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, resp)
}

func (h *Handler) cancelRegistration(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	regID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var refundQueued bool
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		// Canonical per-registration lock prevents AB-BA deadlocks with confirmPayment/handleWebhook.
		if _, lErr := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('reg:' || $1::text, 0))`, regID); lErr != nil {
			return lErr
		}
		var ownerID, eventID uuid.UUID
		var regStatus string
		var checkedInAt, refundCutoff pgtype.Timestamptz
		var startTime time.Time
		if qErr := tx.QueryRow(ctx, `
			SELECT r.user_id, r.event_id, r.registration_status::text, r.checked_in_at, e.refund_cutoff_at, e.start_time
			FROM event_registrations r
			JOIN events e ON e.id = r.event_id
			WHERE r.id = $1 AND r.deleted_at IS NULL FOR UPDATE OF r
		`, regID).Scan(&ownerID, &eventID, &regStatus, &checkedInAt, &refundCutoff, &startTime); qErr != nil {
			return qErr
		}
		if ownerID != uid {
			return httputil.Forbidden("Cannot cancel another user's registration")
		}
		if checkedInAt.Valid {
			return httputil.Conflict("CHECKED_IN_LOCKED", "Cannot cancel after check-in")
		}
		if regStatus != "REGISTERED" && regStatus != "PENDING_PAYMENT" && regStatus != "WAITLISTED" {
			return httputil.Conflict("INVALID_REGISTRATION_STATE", "Registration cannot be cancelled from state "+regStatus)
		}
		if _, uErr := tx.Exec(ctx, `UPDATE event_registrations SET registration_status = 'CANCELLED', deleted_at = NOW() WHERE id = $1`, regID); uErr != nil {
			return uErr
		}
		if regStatus == "REGISTERED" {
			if _, uErr := tx.Exec(ctx, `SELECT public.tekron_sync_registration_count($1)`, regID); uErr != nil {
				return uErr
			}
		}

		cutoff := startTime
		if refundCutoff.Valid {
			cutoff = refundCutoff.Time
		}
		if time.Now().UTC().Before(cutoff) {
			var paidID uuid.UUID
			if qErr := tx.QueryRow(ctx, `SELECT id FROM payments WHERE registration_id = $1 AND status = 'PAID' LIMIT 1 FOR UPDATE`, regID).Scan(&paidID); qErr == nil {
				if _, uErr := tx.Exec(ctx, `UPDATE payments SET status = 'REFUND_PENDING', updated_at = NOW() WHERE id = $1`, paidID); uErr != nil {
					return uErr
				}
				payload, _ := json.Marshal(map[string]any{"paymentId": paidID})
				if _, jErr := tx.Exec(ctx, `INSERT INTO jobs (kind, payload, run_at) VALUES ('payment.refund', $1::jsonb, $2)`, string(payload), time.Now().UTC()); jErr != nil {
					return jErr
				}
				refundQueued = true
			} else if !errors.Is(qErr, pgx.ErrNoRows) {
				return fmt.Errorf("find captured payment: %w", qErr)
			}
		}
		promotePayload, _ := json.Marshal(map[string]any{"eventId": eventID})
		if _, jErr := tx.Exec(ctx, `INSERT INTO jobs (kind, payload, run_at) VALUES ('waitlist.promote', $1::jsonb, $2)`, string(promotePayload), time.Now().UTC()); jErr != nil {
			return jErr
		}
		if !refundQueued {
			emailPayload, _ := json.Marshal(map[string]any{
				"category":       "CANCELLATION_REFUND",
				"registrationId": regID,
				"eventId":        eventID,
				"idempotencyKey": "CANCELLATION_REFUND:" + regID.String(),
			})
			if _, jErr := tx.Exec(ctx, `INSERT INTO jobs (kind, payload, run_at) VALUES ('email.send', $1::jsonb, $2)`, string(emailPayload), time.Now().UTC()); jErr != nil {
				return jErr
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"cancelled": true, "refundQueued": refundQueued})
}

func (h *Handler) listMyRegistrations(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	type regItem struct {
		ID               uuid.UUID  `json:"id"`
		EventID          uuid.UUID  `json:"eventId"`
		EventTitle       string     `json:"eventTitle"`
		EventSlug        string     `json:"eventSlug"`
		RegistrationType string     `json:"registrationType"`
		StartTime        time.Time  `json:"startTime"`
		LocationName     *string    `json:"locationName"`
		Status           string     `json:"status"`
		TeamID           *uuid.UUID `json:"teamId"`
		TeamName         *string    `json:"teamName"`
		JoinCode         *string    `json:"joinCode"`
		TicketCode       *string    `json:"ticketCode"`
		CheckedInAt      *time.Time `json:"checkedInAt"`
	}
	out := make([]regItem, 0, 16)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		rows, qErr := tx.Query(ctx, `
			SELECT r.id, r.event_id, e.title, COALESCE(e.slug, ''), e.registration_type::text, e.start_time, e.location_name,
			       r.registration_status::text, r.team_id, t.name, t.join_code, r.ticket_code, r.checked_in_at
			FROM event_registrations r
			JOIN events e ON e.id = r.event_id
			LEFT JOIN teams t ON t.id = r.team_id
			WHERE r.user_id = $1 AND r.deleted_at IS NULL AND e.fest_id IS NOT NULL
			ORDER BY e.start_time ASC
		`, uid)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var item regItem
			if sErr := rows.Scan(&item.ID, &item.EventID, &item.EventTitle, &item.EventSlug, &item.RegistrationType, &item.StartTime, &item.LocationName, &item.Status, &item.TeamID, &item.TeamName, &item.JoinCode, &item.TicketCode, &item.CheckedInAt); sErr != nil {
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"registrations": out})
}
