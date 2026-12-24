package tekronreg

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/profile"
)

const intentTTL = 30 * time.Minute

func computeIntentCapacity(regType string, maxCap, maxParticipants *int, activeTeams, activeParticipants int) (seatsLeft, participantsLeft *int) {
	if regType == "TEAM" {
		if maxCap != nil {
			rem := *maxCap - activeTeams
			if rem < 0 {
				rem = 0
			}
			seatsLeft = &rem
		}
		if maxParticipants != nil {
			rem := *maxParticipants - activeParticipants
			if rem < 0 {
				rem = 0
			}
			participantsLeft = &rem
		}
		return seatsLeft, participantsLeft
	}
	hasCap := false
	rem := 0
	if maxCap != nil {
		rem = *maxCap - activeParticipants
		hasCap = true
	}
	if maxParticipants != nil {
		pRem := *maxParticipants - activeParticipants
		if !hasCap || pRem < rem {
			rem = pRem
			hasCap = true
		}
	}
	if hasCap {
		if rem < 0 {
			rem = 0
		}
		seatsLeft = &rem
	}
	return seatsLeft, nil
}

func (h *Handler) createRegistrationIntent(w http.ResponseWriter, r *http.Request) {
	var body struct {
		EventID  string  `json:"eventId"`
		Action   string  `json:"action"`
		TeamName *string `json:"teamName"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := uuid.Parse(strings.TrimSpace(body.EventID))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid eventId is required"))
		return
	}
	action := strings.ToUpper(strings.TrimSpace(body.Action))
	if action != "INDIVIDUAL" && action != "CREATE_TEAM" && action != "JOIN_TEAM" {
		httputil.HandleError(w, httputil.BadRequest("action must be INDIVIDUAL, CREATE_TEAM, or JOIN_TEAM"))
		return
	}

	var teamName *string
	if action == "CREATE_TEAM" && body.TeamName != nil {
		trimmed := strings.TrimSpace(*body.TeamName)
		if trimmed != "" {
			if len(trimmed) < 3 || len(trimmed) > 40 {
				httputil.HandleError(w, httputil.BadRequest("teamName must be between 3 and 40 characters"))
				return
			}
			teamName = &trimmed
		}
	}

	// Optional authenticated user (if middleware attached it).
	var boundUser *uuid.UUID
	if uid, ok := middleware.UserIDFromContext(r.Context()); ok && uid != uuid.Nil {
		boundUser = &uid
	}

	ctx := r.Context()
	expiresAt := time.Now().UTC().Add(intentTTL)
	status := "AWAITING_AUTH"
	var claimedAt *time.Time
	if boundUser != nil {
		status = "CLAIMED"
		now := time.Now().UTC()
		claimedAt = &now
	}

	var (
		intentID  uuid.UUID
		eventSlug string
		regType   string
	)
	runTx := func(fn func(tx pgx.Tx, q *sqlc.Queries) error) error {
		if boundUser != nil {
			return database.WithUserContextTx(ctx, h.pool, *boundUser, fn)
		}
		return database.WithSystemTx(ctx, h.pool, fn)
	}
	err = runTx(func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID pgtype.UUID
		var visibility, regState string
		var slug pgtype.Text
		if qErr := tx.QueryRow(ctx, `
			SELECT fest_id, COALESCE(fest_visibility::text, 'HIDDEN'), public.tekron_effective_state(registration_state,fest_visibility,registration_start_time,registration_end_time,end_time)::text, registration_type::text, slug
			FROM events WHERE id = $1 AND deleted_at IS NULL
		`, eventID).Scan(&festID, &visibility, &regState, &regType, &slug); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Event not found")
			}
			return qErr
		}
		if !festID.Valid || visibility != "PUBLISHED" {
			return httputil.NotFound("Published Tekron event not found")
		}
		if regState != "OPEN" {
			return httputil.Conflict("REGISTRATION_CLOSED", "Registration is not currently open for this event")
		}
		if regType == "INDIVIDUAL" && action != "INDIVIDUAL" {
			return httputil.BadRequest("This event accepts individual registrations only")
		}
		if regType == "TEAM" && action == "INDIVIDUAL" {
			return httputil.BadRequest("This event requires team registration (CREATE_TEAM or JOIN_TEAM)")
		}
		eventSlug = slug.String

		// Intentionally does NOT create event_registrations or reserve any seat.
		return tx.QueryRow(ctx, `
			INSERT INTO registration_intents (
				event_id, user_id, action, registration_type, status, team_name, expires_at, claimed_at
			) VALUES ($1, $2, $3, $4::"RegistrationType", $5, $6, $7, $8)
			RETURNING id
		`, eventID, boundUser, action, regType, status, teamName, expiresAt, claimedAt).Scan(&intentID)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	httputil.WriteJSON(w, http.StatusCreated, map[string]any{
		"intentId":         intentID,
		"eventId":          eventID,
		"eventSlug":        eventSlug,
		"action":           action,
		"registrationType": regType,
		"status":           status,
		"expiresAt":        expiresAt,
	})
}

func (h *Handler) getRegistrationIntent(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	intentID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	ctx := r.Context()
	var resp map[string]any
	var intentExpired bool
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var (
			eventID         uuid.UUID
			ownerID         pgtype.UUID
			action          string
			regType         string
			status          string
			teamName        *string
			regID           pgtype.UUID
			expiresAt       time.Time
			title           string
			slug            pgtype.Text
			startTime       time.Time
			endTime         time.Time
			locName         *string
			isPaid          bool
			pricePaise      int64
			maxCap          *int
			maxParticipants *int
			regCount        int
			regState        string
			teamMin         *int
			teamMax         *int
			visibility      string
			waitlistEnabled bool
		)
		if qErr := tx.QueryRow(ctx, `
			SELECT ri.event_id, ri.user_id, ri.action, ri.registration_type::text, ri.status, ri.team_name, ri.registration_id, ri.expires_at,
			       e.title, e.slug, e.start_time, e.end_time, e.location_name, e.is_paid, e.price_paise,
			       e.max_capacity, e.max_participants, e.registration_count, public.tekron_effective_state(e.registration_state,e.fest_visibility,e.registration_start_time,e.registration_end_time,e.end_time)::text, e.team_min, e.team_max,
			       COALESCE(e.fest_visibility::text, 'HIDDEN'), e.waitlist_enabled
			FROM registration_intents ri
			JOIN events e ON e.id = ri.event_id
			WHERE ri.id = $1 AND e.deleted_at IS NULL
		`, intentID).Scan(
			&eventID, &ownerID, &action, &regType, &status, &teamName, &regID, &expiresAt,
			&title, &slug, &startTime, &endTime, &locName, &isPaid, &pricePaise,
			&maxCap, &maxParticipants, &regCount, &regState, &teamMin, &teamMax, &visibility, &waitlistEnabled,
		); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Registration intent not found")
			}
			return qErr
		}
		if ownerID.Valid && uuid.UUID(ownerID.Bytes) != uid {
			return httputil.Forbidden("Cannot access another participant's registration intent")
		}
		if status != "COMPLETED" && time.Now().UTC().After(expiresAt) {
			if _, uErr := tx.Exec(ctx, `UPDATE registration_intents SET status = 'EXPIRED', updated_at = NOW() WHERE id = $1 AND status IN ('AWAITING_AUTH', 'CLAIMED')`, intentID); uErr != nil {
				return uErr
			}
			intentExpired = true
			return nil
		}

		var termsVer int
		var termsAcceptedAt pgtype.Timestamptz
		profileErr := tx.QueryRow(ctx, `SELECT terms_version, terms_accepted_at FROM participant_profiles WHERE user_id = $1`, uid).Scan(&termsVer, &termsAcceptedAt)
		profileCompleted := profileErr == nil
		termsCurrent := profileCompleted && termsAcceptedAt.Valid && termsVer >= profile.CurrentTermsVersion

		var activeTeams, activeParticipants int32
		if regType == "TEAM" && maxCap != nil {
			if qErr := tx.QueryRow(ctx, `SELECT public.tekron_event_active_team_count($1)`, eventID).Scan(&activeTeams); qErr != nil {
				return qErr
			}
		}
		if (regType == "TEAM" && maxParticipants != nil) || (regType != "TEAM" && maxCap != nil) {
			if qErr := tx.QueryRow(ctx, `SELECT public.tekron_event_active_seat_count($1)`, eventID).Scan(&activeParticipants); qErr != nil {
				return qErr
			}
		}
		seatsLeft, participantsLeft := computeIntentCapacity(regType, maxCap, maxParticipants, int(activeTeams), int(activeParticipants))

		// Lost-response recovery: detect any existing active registration for (event_id, uid).
		var existingReg map[string]any
		var exID uuid.UUID
		var exStatus string
		var exTicket, exJoinCode pgtype.Text
		if qErr := tx.QueryRow(ctx, `
			SELECT r.id, r.registration_status::text, r.ticket_code, t.join_code
			FROM event_registrations r
			LEFT JOIN teams t ON t.id = r.team_id
			WHERE r.event_id = $1 AND r.user_id = $2
			  AND r.registration_status IN ('REGISTERED', 'PENDING_PAYMENT', 'WAITLISTED')
			  AND r.deleted_at IS NULL
			ORDER BY r.registered_at DESC
			LIMIT 1
		`, eventID, uid).Scan(&exID, &exStatus, &exTicket, &exJoinCode); qErr == nil {
			existingReg = map[string]any{
				"registrationId": exID,
				"status":         exStatus,
				"ticketCode":     exTicket.String,
				"joinCode":       exJoinCode.String,
			}
		}

		var regIDStr *string
		if regID.Valid {
			s := uuid.UUID(regID.Bytes).String()
			regIDStr = &s
		}

		resp = map[string]any{
			"intent": map[string]any{
				"id":               intentID,
				"eventId":          eventID,
				"action":           action,
				"registrationType": regType,
				"status":           status,
				"teamName":         teamName,
				"registrationId":   regIDStr,
				"expiresAt":        expiresAt,
			},
			"event": map[string]any{
				"id":                eventID,
				"title":             title,
				"slug":              slug.String,
				"startTime":         startTime,
				"endTime":           endTime,
				"locationName":      locName,
				"isPaid":            isPaid,
				"pricePaise":        pricePaise,
				"maxCapacity":       maxCap,
				"maxParticipants":   maxParticipants,
				"seatsLeft":         seatsLeft,
				"participantsLeft":  participantsLeft,
				"waitlistEnabled":   waitlistEnabled,
				"registrationCount": regCount,
				"registrationState": regState,
				"registrationType":  regType,
				"teamMin":           teamMin,
				"teamMax":           teamMax,
				"visibility":        visibility,
			},
			"existingRegistration": existingReg,
			"profileCompleted":     profileCompleted,
			"termsCurrent":         termsCurrent,
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if intentExpired {
		httputil.HandleError(w, &httputil.DomainError{Status: http.StatusGone, Code: "INTENT_EXPIRED", Detail: "Registration intent has expired; please start again from the event page"})
		return
	}
	httputil.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) claimRegistrationIntent(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	intentID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	ctx := r.Context()
	var status string
	var claimExpired bool
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var ownerID pgtype.UUID
		var expiresAt time.Time
		if qErr := tx.QueryRow(ctx, `
			SELECT user_id, status, expires_at FROM registration_intents WHERE id = $1 FOR UPDATE
		`, intentID).Scan(&ownerID, &status, &expiresAt); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Registration intent not found")
			}
			return qErr
		}
		if ownerID.Valid && uuid.UUID(ownerID.Bytes) != uid {
			return httputil.Forbidden("Registration intent is already claimed by another user")
		}
		if status == "COMPLETED" && ownerID.Valid {
			return nil
		}
		if status == "CANCELLED" {
			return httputil.Conflict("INTENT_NOT_CLAIMABLE", "Registration intent has been cancelled")
		}
		if time.Now().UTC().After(expiresAt) {
			if _, uErr := tx.Exec(ctx, `UPDATE registration_intents SET status = 'EXPIRED', updated_at = NOW() WHERE id = $1`, intentID); uErr != nil {
				return uErr
			}
			claimExpired = true
			return nil
		}
		if ownerID.Valid && status == "CLAIMED" {
			return nil
		}
		status = "CLAIMED"
		_, uErr := tx.Exec(ctx, `
			UPDATE registration_intents
			SET user_id = $2, status = 'CLAIMED', claimed_at = NOW(), updated_at = NOW()
			WHERE id = $1
		`, intentID, uid)
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if claimExpired {
		httputil.HandleError(w, &httputil.DomainError{Status: http.StatusGone, Code: "INTENT_EXPIRED", Detail: "Registration intent has expired"})
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"intentId": intentID, "status": status})
}

func (h *Handler) updateRegistrationIntent(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	intentID, err := httputil.ParseUUIDParam(r, "id")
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
	trimmed := strings.TrimSpace(body.TeamName)
	if len(trimmed) < 3 || len(trimmed) > 40 {
		httputil.HandleError(w, httputil.BadRequest("teamName must be between 3 and 40 characters"))
		return
	}

	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var ownerID pgtype.UUID
		var action, status string
		if qErr := tx.QueryRow(ctx, `
			SELECT user_id, action, status FROM registration_intents WHERE id = $1 FOR UPDATE
		`, intentID).Scan(&ownerID, &action, &status); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Registration intent not found")
			}
			return qErr
		}
		if !ownerID.Valid || uuid.UUID(ownerID.Bytes) != uid {
			return httputil.Forbidden("Cannot modify another participant's intent")
		}
		if action != "CREATE_TEAM" {
			return httputil.BadRequest("teamName can only be set on CREATE_TEAM intents")
		}
		if status != "CLAIMED" {
			return httputil.Conflict("INTENT_NOT_EDITABLE", "Registration intent is no longer editable")
		}
		_, uErr := tx.Exec(ctx, `UPDATE registration_intents SET team_name = $2, updated_at = NOW() WHERE id = $1`, intentID, trimmed)
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"intentId": intentID, "teamName": trimmed})
}

func (h *Handler) completeRegistrationIntent(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	intentID, err := httputil.ParseUUIDParam(r, "id")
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
	regID, err := uuid.Parse(strings.TrimSpace(body.RegistrationID))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid registrationId is required"))
		return
	}

	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var ownerID pgtype.UUID
		var existingRegID pgtype.UUID
		var eventID uuid.UUID
		var status string
		if qErr := tx.QueryRow(ctx, `
			SELECT user_id, event_id, status, registration_id FROM registration_intents WHERE id = $1 FOR UPDATE
		`, intentID).Scan(&ownerID, &eventID, &status, &existingRegID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Registration intent not found")
			}
			return qErr
		}
		if !ownerID.Valid || uuid.UUID(ownerID.Bytes) != uid {
			return httputil.Forbidden("Cannot complete another participant's intent")
		}
		if status == "COMPLETED" {
			if existingRegID.Valid && uuid.UUID(existingRegID.Bytes) == regID {
				return nil
			}
			return httputil.Conflict("INTENT_ALREADY_COMPLETED", "Registration intent has already been consumed for a different registration")
		}
		if status != "CLAIMED" {
			return httputil.Conflict("INTENT_NOT_ACTIVE", "Registration intent is not active")
		}
		var regMatches bool
		if qErr := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM event_registrations
				WHERE id = $1 AND event_id = $2 AND user_id = $3 AND deleted_at IS NULL
			)
		`, regID, eventID, uid).Scan(&regMatches); qErr != nil {
			return qErr
		}
		if !regMatches {
			return httputil.BadRequest("Registration does not match this participant and event")
		}
		_, uErr := tx.Exec(ctx, `
			UPDATE registration_intents
			SET status = 'COMPLETED', registration_id = $2, consumed_at = NOW(), updated_at = NOW()
			WHERE id = $1
		`, intentID, regID)
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"intentId": intentID, "status": "COMPLETED", "registrationId": regID})
}

func (h *Handler) cancelRegistrationIntent(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	intentID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var ownerID pgtype.UUID
		if qErr := tx.QueryRow(ctx, `SELECT user_id FROM registration_intents WHERE id = $1 FOR UPDATE`, intentID).Scan(&ownerID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Registration intent not found")
			}
			return qErr
		}
		if !ownerID.Valid || uuid.UUID(ownerID.Bytes) != uid {
			return httputil.Forbidden("Cannot cancel another participant's intent")
		}
		_, uErr := tx.Exec(ctx, `UPDATE registration_intents SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1 AND status IN ('AWAITING_AUTH', 'CLAIMED')`, intentID)
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"intentId": intentID, "status": "CANCELLED"})
}
