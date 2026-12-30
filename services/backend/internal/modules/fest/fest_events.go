package fest

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

//nolint:unused // unmounted Tekron event helper kept for follow-up cleanup
var slugRe = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

//nolint:unused // unmounted Tekron event helper kept for follow-up cleanup
type eventUpsertPayload struct {
	FestID                   string         `json:"festId"`
	DepartmentID             *string        `json:"departmentId"`
	Title                    string         `json:"title"`
	Slug                     string         `json:"slug"`
	Description              *string        `json:"description"`
	EventType                *string        `json:"eventType"`
	LocationName             *string        `json:"locationName"`
	StartTime                time.Time      `json:"startTime"`
	EndTime                  time.Time      `json:"endTime"`
	RegistrationStartTime    *time.Time     `json:"registrationStartTime"`
	RegistrationEndTime      *time.Time     `json:"registrationEndTime"`
	RegistrationState        string         `json:"registrationState"`
	RegistrationType         string         `json:"registrationType"`
	MaxCapacity              *int32         `json:"maxCapacity"`
	MaxParticipants          *int32         `json:"maxParticipants"`
	WaitlistEnabled          bool           `json:"waitlistEnabled"`
	TeamMin                  *int32         `json:"teamMin"`
	TeamMax                  *int32         `json:"teamMax"`
	IsPaid                   bool           `json:"isPaid"`
	PricePaise               int64          `json:"pricePaise"`
	Currency                 *string        `json:"currency"`
	RefundCutoffAt           *time.Time     `json:"refundCutoffAt"`
	HasResults               bool           `json:"hasResults"`
	CertEnabled              bool           `json:"certEnabled"`
	AwardParticipationPoints bool           `json:"awardParticipationPoints"`
	PointsConfig             map[string]any `json:"pointsConfig"`
	Content                  map[string]any `json:"content"`
	Version                  int32          `json:"version"`
}

//nolint:unused // unmounted Tekron event helper kept for follow-up cleanup
func validateEventPayload(p *eventUpsertPayload) error {
	p.Title = strings.TrimSpace(p.Title)
	p.Slug = strings.ToLower(strings.TrimSpace(p.Slug))
	if len(p.Title) < 3 || len(p.Title) > 120 {
		return httputil.BadRequest("Event title must be between 3 and 120 characters")
	}
	if !slugRe.MatchString(p.Slug) || len(p.Slug) > 80 {
		return httputil.BadRequest("Slug must be lowercase alphanumeric with hyphens (1-80 chars)")
	}
	if p.EventType != nil {
		switch strings.ToUpper(strings.TrimSpace(*p.EventType)) {
		case "", "WORKSHOP", "SEMINAR", "COMPETITION", "MEETUP", "HACKATHON", "OTHER", "CULTURAL", "SPORTS":
		default:
			return httputil.BadRequest("Unknown event type")
		}
	}
	if p.StartTime.IsZero() || p.EndTime.IsZero() || !p.EndTime.After(p.StartTime) {
		return httputil.BadRequest("Event endTime must be after startTime")
	}
	if p.RegistrationStartTime != nil && p.RegistrationEndTime != nil && !p.RegistrationEndTime.After(*p.RegistrationStartTime) {
		return httputil.BadRequest("Registration end time must be after registration start time")
	}

	regState := strings.ToUpper(strings.TrimSpace(p.RegistrationState))
	if regState == "" {
		regState = "OPEN"
	}
	if regState != "OPEN" && regState != "CLOSED" && regState != "SCHEDULED" {
		return httputil.BadRequest("registrationState must be OPEN, CLOSED, or SCHEDULED")
	}
	if regState == "SCHEDULED" && (p.RegistrationStartTime == nil || p.RegistrationEndTime == nil) {
		return httputil.BadRequest("Scheduled registration requires an opening and closing time")
	}
	p.RegistrationState = regState

	regType := strings.ToUpper(strings.TrimSpace(p.RegistrationType))
	if regType == "SOLO" || regType == "" {
		regType = "INDIVIDUAL"
	}
	if regType != "INDIVIDUAL" && regType != "TEAM" {
		return httputil.BadRequest("registrationType must be INDIVIDUAL or TEAM")
	}
	p.RegistrationType = regType

	if p.MaxCapacity != nil && *p.MaxCapacity < 1 {
		return httputil.BadRequest("maxCapacity must be at least 1")
	}
	if p.MaxParticipants != nil && *p.MaxParticipants < 1 {
		return httputil.BadRequest("maxParticipants must be at least 1")
	}
	if regType == "TEAM" {
		tMin := int32(1)
		if p.TeamMin != nil {
			tMin = *p.TeamMin
		}
		if tMin < 1 {
			return httputil.BadRequest("teamMin must be at least 1")
		}
		if p.TeamMax != nil && *p.TeamMax < tMin {
			return httputil.BadRequest("teamMax must be greater than or equal to teamMin")
		}
	}
	if p.IsPaid && p.PricePaise <= 0 {
		return httputil.BadRequest("Paid events must have pricePaise > 0")
	}
	if !p.IsPaid && p.PricePaise != 0 {
		p.PricePaise = 0
	}
	return nil
}

func writeAuditLog(ctx context.Context, tx pgx.Tx, actorID, entityID uuid.UUID, action string, prev, next any, ip string) error {
	prevJSON, err := json.Marshal(prev)
	if err != nil {
		return fmt.Errorf("encode previous audit state: %w", err)
	}
	nextJSON, err := json.Marshal(next)
	if err != nil {
		return fmt.Errorf("encode new audit state: %w", err)
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, ip_address)
		VALUES ($1, $2, 'TEKRON_EVENT', $3, $4::jsonb, $5::jsonb, $6)
	`, actorID, action, entityID, string(prevJSON), string(nextJSON), ip)
	return err
}

//nolint:unused // unmounted Tekron event helper kept for follow-up cleanup
func (h *Handler) createStaffEvent(w http.ResponseWriter, r *http.Request) {
	actorID, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body eventUpsertPayload
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	festID, pErr := uuid.Parse(strings.TrimSpace(body.FestID))
	if pErr != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid festId is required"))
		return
	}
	if vErr := validateEventPayload(&body); vErr != nil {
		httputil.HandleError(w, vErr)
		return
	}

	var deptID pgtype.UUID
	if body.DepartmentID != nil && strings.TrimSpace(*body.DepartmentID) != "" {
		parsed, dErr := uuid.Parse(strings.TrimSpace(*body.DepartmentID))
		if dErr != nil {
			httputil.HandleError(w, httputil.BadRequest("Invalid departmentId"))
			return
		}
		deptID = pgtype.UUID{Bytes: parsed, Valid: true}
	}

	evType := "COMPETITION"
	if body.EventType != nil && strings.TrimSpace(*body.EventType) != "" {
		evType = strings.ToUpper(strings.TrimSpace(*body.EventType))
	}
	currency := "INR"
	if body.Currency != nil && strings.TrimSpace(*body.Currency) != "" {
		currency = strings.ToUpper(strings.TrimSpace(*body.Currency))
	}
	pointsJSON, err := json.Marshal(nonNilMap(body.PointsConfig))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Invalid points configuration"))
		return
	}
	contentJSON, err := json.Marshal(nonNilMap(body.Content))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Invalid event content"))
		return
	}

	ctx := r.Context()
	var createdID uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		isSRC, sErr := middleware.IsFestSRC(ctx, tx, actorID, festID)
		if sErr != nil {
			return sErr
		}
		if !isSRC {
			if !deptID.Valid {
				return httputil.Forbidden("SRC role required to create departmentless fest events")
			}
			var inDept bool
			if qErr := tx.QueryRow(ctx, `
				SELECT EXISTS (
					SELECT 1 FROM fest_members
					WHERE fest_id = $1 AND user_id = $2 AND active = true
					  AND fest_role IN ('HEAD', 'SUBHEAD') AND department_id = $3
				)
			`, festID, actorID, uuid.UUID(deptID.Bytes)).Scan(&inDept); qErr != nil {
				return qErr
			}
			if !inDept {
				return httputil.Forbidden("You can only create events in your authorized department")
			}
		}

		if deptID.Valid {
			var deptMatchesFest bool
			if qErr := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM departments WHERE id = $1 AND fest_id = $2)`, uuid.UUID(deptID.Bytes), festID).Scan(&deptMatchesFest); qErr != nil {
				return qErr
			}
			if !deptMatchesFest {
				return httputil.BadRequest("departmentId does not belong to this fest")
			}
		}

		var slugTaken bool
		if qErr := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM events WHERE fest_id = $1 AND slug = $2 AND deleted_at IS NULL)`, festID, body.Slug).Scan(&slugTaken); qErr != nil {
			return qErr
		}
		if slugTaken {
			return httputil.Conflict("SLUG_TAKEN", "An event with this slug already exists in this fest")
		}

		createdID = uuid.New()
		if _, execErr := tx.Exec(ctx, `
			INSERT INTO events (
				id, title, description, start_time, end_time, location_name, event_type, visibility,
				registration_type, created_by, fest_id, department_id, slug, fest_visibility,
				is_paid, price_paise, currency, refund_cutoff_at, max_capacity, max_participants,
				waitlist_enabled, registration_state, registration_start_time, registration_end_time,
				team_min, team_max, has_results, cert_enabled, points_config,
				award_participation_points, content, version
			) VALUES (
				$1, $2, $3, $4, $5, $6, $7::"EventType", NULL,
				$8::"RegistrationType", $9, $10, $11, $12, 'HIDDEN'::"TekronEventVisibility",
				$13, $14, $15, $16, $17, $18,
				$19, $20::"TekronRegState", $21, $22,
				$23, $24, $25, $26, $27::jsonb,
				$28, $29::jsonb, 1
			)
		`, createdID, body.Title, body.Description, body.StartTime.UTC(), body.EndTime.UTC(), body.LocationName, evType,
			body.RegistrationType, actorID, festID, deptID, body.Slug,
			body.IsPaid, body.PricePaise, currency, body.RefundCutoffAt, body.MaxCapacity, body.MaxParticipants,
			body.WaitlistEnabled, body.RegistrationState, body.RegistrationStartTime, body.RegistrationEndTime,
			body.TeamMin, body.TeamMax, body.HasResults, body.CertEnabled, string(pointsJSON),
			body.AwardParticipationPoints, string(contentJSON)); execErr != nil {
			return execErr
		}

		if err := writeAuditLog(ctx, tx, actorID, createdID, "EVENT_CREATE", nil, map[string]any{
			"title": body.Title, "slug": body.Slug, "visibility": "HIDDEN",
		}, r.RemoteAddr); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"id": createdID, "slug": body.Slug, "fest_visibility": "HIDDEN", "version": 1})
}

func (h *Handler) getStaffEvent(w http.ResponseWriter, r *http.Request) {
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
	var payload map[string]any
	err = database.WithUserContextReadOnlyTx(ctx, h.pool, actorID, func(tx pgx.Tx, q *sqlc.Queries) error {
		if !h.canManageFestEvent(ctx, tx, q, actorID, eventID) {
			return httputil.Forbidden("Insufficient permissions to manage this event")
		}

		var title, evType, regState, regType, currency string
		var slug, desc, loc, vis pgtype.Text
		var festID, deptID pgtype.UUID
		var startTime, endTime time.Time
		var regStart, regEnd, refundCutoff pgtype.Timestamptz
		var maxCap, maxPart, teamMin, teamMax pgtype.Int4
		var regCount, version int32
		var isPaid, waitlist, hasRes, certEn, awardPts bool
		var pricePaise int64
		var pointsRaw, contentRaw []byte

		if qErr := tx.QueryRow(ctx, `
			SELECT title, description, start_time, end_time, location_name, event_type::text,
			       slug, fest_id, department_id, fest_visibility::text,
			       is_paid, price_paise, currency, refund_cutoff_at,
			       max_capacity, max_participants, registration_count, waitlist_enabled,
			       registration_state::text, registration_start_time, registration_end_time,
			       registration_type::text, team_min, team_max, has_results, cert_enabled,
			       points_config, award_participation_points, content, version
			FROM events WHERE id = $1 AND deleted_at IS NULL
		`, eventID).Scan(
			&title, &desc, &startTime, &endTime, &loc, &evType,
			&slug, &festID, &deptID, &vis,
			&isPaid, &pricePaise, &currency, &refundCutoff,
			&maxCap, &maxPart, &regCount, &waitlist,
			&regState, &regStart, &regEnd,
			&regType, &teamMin, &teamMax, &hasRes, &certEn,
			&pointsRaw, &awardPts, &contentRaw, &version,
		); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Event not found")
			}
			return qErr
		}

		var confirmed, pending, waitlisted, checkedIn, teamCount, indivCount, paidCount int64
		if err := tx.QueryRow(ctx, `SELECT confirmed,pending,waitlisted,checked_in,teams,individuals,paid
			FROM public.tekron_staff_event_totals($1)`, eventID).Scan(&confirmed, &pending, &waitlisted, &checkedIn, &teamCount, &indivCount, &paidCount); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return httputil.Forbidden("Insufficient permission to view event statistics")
			}
			return fmt.Errorf("load staff event totals: %w", err)
		}

		var pointsCfg, contentCfg map[string]any
		if err := json.Unmarshal(pointsRaw, &pointsCfg); err != nil {
			return fmt.Errorf("decode pointsRaw: %w", err)
		}
		if err := json.Unmarshal(contentRaw, &contentCfg); err != nil {
			return fmt.Errorf("decode contentRaw: %w", err)
		}

		var seatsLeft *int64
		if maxCap.Valid {
			rem := int64(maxCap.Int32) - (confirmed + pending)
			if rem < 0 {
				rem = 0
			}
			seatsLeft = &rem
		}

		payload = map[string]any{
			"event": map[string]any{
				"id":                       eventID,
				"festId":                   festID,
				"departmentId":             deptID,
				"title":                    title,
				"slug":                     slug,
				"description":              desc,
				"eventType":                evType,
				"locationName":             loc,
				"startTime":                startTime,
				"endTime":                  endTime,
				"festVisibility":           vis,
				"isPaid":                   isPaid,
				"pricePaise":               pricePaise,
				"currency":                 currency,
				"refundCutoffAt":           refundCutoff,
				"maxCapacity":              maxCap,
				"maxParticipants":          maxPart,
				"registrationCount":        regCount,
				"waitlistEnabled":          waitlist,
				"registrationState":        regState,
				"registrationStartTime":    regStart,
				"registrationEndTime":      regEnd,
				"registrationType":         regType,
				"teamMin":                  teamMin,
				"teamMax":                  teamMax,
				"hasResults":               hasRes,
				"certEnabled":              certEn,
				"awardParticipationPoints": awardPts,
				"pointsConfig":             nonNilMap(pointsCfg),
				"content":                  nonNilMap(contentCfg),
				"version":                  version,
			},
			"stats": map[string]any{
				"confirmedCount":      confirmed,
				"pendingPaymentCount": pending,
				"waitlistedCount":     waitlisted,
				"checkedInCount":      checkedIn,
				"teamCount":           teamCount,
				"individualCount":     indivCount,
				"paidCount":           paidCount,
				"seatsLeft":           seatsLeft,
				"paymentsMode":        h.cfg.PaymentsMode,
			},
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, payload)
}

//nolint:unused // unmounted Tekron event helper kept for follow-up cleanup
func (h *Handler) updateStaffEvent(w http.ResponseWriter, r *http.Request) {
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
	var body eventUpsertPayload
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	if body.Version < 1 {
		httputil.HandleError(w, httputil.BadRequest("Event version is required for optimistic locking"))
		return
	}
	if vErr := validateEventPayload(&body); vErr != nil {
		httputil.HandleError(w, vErr)
		return
	}

	var deptID pgtype.UUID
	if body.DepartmentID != nil && strings.TrimSpace(*body.DepartmentID) != "" {
		parsed, dErr := uuid.Parse(strings.TrimSpace(*body.DepartmentID))
		if dErr != nil {
			httputil.HandleError(w, httputil.BadRequest("Invalid departmentId"))
			return
		}
		deptID = pgtype.UUID{Bytes: parsed, Valid: true}
	}

	pointsJSON, err := json.Marshal(nonNilMap(body.PointsConfig))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Invalid points configuration"))
		return
	}
	contentJSON, err := json.Marshal(nonNilMap(body.Content))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Invalid event content"))
		return
	}

	ctx := r.Context()
	var newVersion int32
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, q *sqlc.Queries) error {
		if !h.canManageFestEvent(ctx, tx, q, actorID, eventID) {
			return httputil.Forbidden("Insufficient permissions to edit this event")
		}

		var festID pgtype.UUID
		var curRegType string
		var curIsPaid bool
		var curPrice int64
		var curVersion int32
		var curTitle string
		var curSlug pgtype.Text
		var curVisibility string
		var curStart, curEnd time.Time
		var currentDept pgtype.UUID
		if qErr := tx.QueryRow(ctx, `
			SELECT fest_id, registration_type::text, is_paid, price_paise, version, title, slug,
			       COALESCE(fest_visibility::text, 'HIDDEN'), start_time, end_time, department_id
			FROM events WHERE id = $1 AND deleted_at IS NULL FOR UPDATE
		`, eventID).Scan(&festID, &curRegType, &curIsPaid, &curPrice, &curVersion, &curTitle, &curSlug, &curVisibility, &curStart, &curEnd, &currentDept); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Event not found")
			}
			return qErr
		}
		if !festID.Valid {
			return httputil.NotFound("Festival event not found")
		}
		if currentDept != deptID {
			central, err := middleware.IsFestSRC(ctx, tx, actorID, uuid.UUID(festID.Bytes))
			if err != nil {
				return err
			}
			if !central {
				return httputil.Forbidden("Only central staff can move an event between departments")
			}
		}
		if body.Version != curVersion {
			return httputil.Conflict("VERSION_CONFLICT", "Event was modified by another staff member; reload and retry")
		}

		if festID.Valid && deptID.Valid {
			var deptMatchesFest bool
			if qErr := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM departments WHERE id = $1 AND fest_id = $2)`, uuid.UUID(deptID.Bytes), uuid.UUID(festID.Bytes)).Scan(&deptMatchesFest); qErr != nil {
				return qErr
			}
			if !deptMatchesFest {
				return httputil.BadRequest("departmentId does not belong to this fest")
			}
		}

		if festID.Valid {
			var slugTaken bool
			if qErr := tx.QueryRow(ctx, `
				SELECT EXISTS (SELECT 1 FROM events WHERE fest_id = $1 AND slug = $2 AND id <> $3 AND deleted_at IS NULL)
			`, uuid.UUID(festID.Bytes), body.Slug, eventID).Scan(&slugTaken); qErr != nil {
				return qErr
			}
			if slugTaken {
				return httputil.Conflict("SLUG_TAKEN", "Another event in this fest already uses this slug")
			}
		}

		// Protect existing registrations & payments from unsafe configuration changes.
		var totalRegs, activeCommitted, activeParticipants, paidCount int32
		if qErr := tx.QueryRow(ctx, `
			SELECT
				COUNT(*)::int,
				CASE WHEN $2 = 'TEAM' THEN
					COUNT(DISTINCT team_id) FILTER (WHERE registration_status = 'REGISTERED' OR (registration_status = 'PENDING_PAYMENT' AND hold_expires_at > NOW()))::int
				ELSE
					COUNT(*) FILTER (WHERE registration_status = 'REGISTERED' OR (registration_status = 'PENDING_PAYMENT' AND hold_expires_at > NOW()))::int
				END,
				COUNT(*) FILTER (WHERE registration_status = 'REGISTERED' OR (registration_status = 'PENDING_PAYMENT' AND hold_expires_at > NOW()))::int
			FROM event_registrations WHERE event_id = $1 AND deleted_at IS NULL
		`, eventID, curRegType).Scan(&totalRegs, &activeCommitted, &activeParticipants); qErr != nil {
			return qErr
		}

		if totalRegs > 0 && body.RegistrationType != curRegType {
			return httputil.Conflict("UNSAFE_REGISTRATION_TYPE_CHANGE", "Cannot change registrationType after registrations exist")
		}
		if body.MaxCapacity != nil && *body.MaxCapacity < activeCommitted {
			return httputil.Conflict("CAPACITY_BELOW_COMMITMENTS", "Cannot reduce maxCapacity below current active commitments")
		}
		if body.MaxParticipants != nil && *body.MaxParticipants < activeParticipants {
			return httputil.Conflict("CAPACITY_BELOW_COMMITMENTS", "Cannot reduce maxParticipants below current active participants")
		}

		if queryErr := tx.QueryRow(ctx, `
			SELECT COUNT(*)::int FROM payments p
			JOIN event_registrations r ON r.id = p.registration_id
			WHERE r.event_id = $1 AND p.status IN ('PAID', 'REFUND_PENDING')
		`, eventID).Scan(&paidCount); queryErr != nil {
			return queryErr
		}
		if paidCount > 0 && (body.IsPaid != curIsPaid || body.PricePaise != curPrice) {
			return httputil.Conflict("UNSAFE_PRICING_CHANGE", "Cannot alter pricing after payments have been captured")
		}

		if curRegType == "TEAM" && totalRegs > 0 && (body.TeamMin != nil || body.TeamMax != nil) {
			var minTeamSize, maxTeamSize int32
			if queryErr := tx.QueryRow(ctx, `
				SELECT COALESCE(MIN(cnt), 0)::int, COALESCE(MAX(cnt), 0)::int FROM (
					SELECT COUNT(*) AS cnt FROM event_registrations
					WHERE event_id = $1 AND team_id IS NOT NULL AND deleted_at IS NULL AND registration_status IN ('REGISTERED', 'PENDING_PAYMENT')
					GROUP BY team_id
				) t
			`, eventID).Scan(&minTeamSize, &maxTeamSize); queryErr != nil {
				return queryErr
			}
			if body.TeamMax != nil && maxTeamSize > *body.TeamMax {
				return httputil.Conflict("UNSAFE_TEAM_BOUNDS", "Existing team exceeds the requested teamMax")
			}
			if body.TeamMin != nil && minTeamSize > 0 && minTeamSize < *body.TeamMin {
				return httputil.Conflict("UNSAFE_TEAM_BOUNDS", "Existing team has fewer members than requested teamMin")
			}
		}

		currency := "INR"
		if body.Currency != nil && strings.TrimSpace(*body.Currency) != "" {
			currency = strings.ToUpper(strings.TrimSpace(*body.Currency))
		}
		evType := "COMPETITION"
		if body.EventType != nil && strings.TrimSpace(*body.EventType) != "" {
			evType = strings.ToUpper(strings.TrimSpace(*body.EventType))
		}

		if qErr := tx.QueryRow(ctx, `
			UPDATE events SET
				title = $2,
				description = $3,
				start_time = $4,
				end_time = $5,
				location_name = $6,
				event_type = $7::"EventType",
				department_id = $8,
				slug = $9,
				is_paid = $10,
				price_paise = $11,
				currency = $12,
				refund_cutoff_at = $13,
				max_capacity = $14,
				max_participants = $15,
				waitlist_enabled = $16,
				registration_state = $17::"TekronRegState",
				registration_start_time = $18,
				registration_end_time = $19,
				registration_type = $20::"RegistrationType",
				team_min = $21,
				team_max = $22,
				has_results = $23,
				cert_enabled = $24,
				points_config = $25::jsonb,
				award_participation_points = $26,
				content = $27::jsonb,
				version = version + 1,
				updated_at = NOW()
			WHERE id = $1
			RETURNING version
		`, eventID, body.Title, body.Description, body.StartTime.UTC(), body.EndTime.UTC(), body.LocationName, evType,
			deptID, body.Slug, body.IsPaid, body.PricePaise, currency, body.RefundCutoffAt,
			body.MaxCapacity, body.MaxParticipants, body.WaitlistEnabled, body.RegistrationState,
			body.RegistrationStartTime, body.RegistrationEndTime, body.RegistrationType,
			body.TeamMin, body.TeamMax, body.HasResults, body.CertEnabled, string(pointsJSON),
			body.AwardParticipationPoints, string(contentJSON)).Scan(&newVersion); qErr != nil {
			return qErr
		}

		if err := writeAuditLog(ctx, tx, actorID, eventID, "EVENT_UPDATE", map[string]any{
			"title": curTitle, "slug": curSlug.String, "version": curVersion,
		}, map[string]any{
			"title": body.Title, "slug": body.Slug, "version": newVersion,
		}, r.RemoteAddr); err != nil {
			return err
		}

		// The lifecycle trigger handles venue-only changes. A timing change,
		// including a combined move and reschedule, needs one job per registration.
		if curVisibility == "PUBLISHED" && (!curStart.Equal(body.StartTime) || !curEnd.Equal(body.EndTime)) {
			if _, err := tx.Exec(ctx, `
     INSERT INTO jobs(kind,payload,run_at)
     SELECT 'email.send',jsonb_build_object(
       'category','SCHEDULE_VENUE_CHANGE','registrationId',r.id,'eventId',r.event_id,
       'idempotencyKey',concat('SCHEDULE_VENUE_CHANGE:',r.event_id,':',r.id,':v',$2::integer)
     ),now()
     FROM event_registrations r
     WHERE r.event_id=$1 AND r.registration_status='REGISTERED' AND r.deleted_at IS NULL
   `, eventID, newVersion); err != nil {
				return fmt.Errorf("queue reschedule notices: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	h.mu.Lock()
	delete(h.liveCache, eventID)
	h.festCache = make(map[string]cacheEntry, 4)
	h.mu.Unlock()
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"id": eventID, "version": newVersion})
}

func nonNilMap(m map[string]any) map[string]any {
	if m == nil {
		return map[string]any{}
	}
	return m
}
