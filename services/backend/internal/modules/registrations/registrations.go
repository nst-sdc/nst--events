// Package registrations implements Phase F event registration endpoints.
package registrations

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/mail"
	"net/url"
	"slices"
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
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/notifications"
)

// Handler serves registration endpoints under /v1.
type Handler struct {
	pool *database.AppPool
}

// NewHandler constructs a registrations Handler.
func NewHandler(pool *database.AppPool) *Handler {
	return &Handler{pool: pool}
}

// MountEventRoutes registers /events/{id}/* registration routes under /v1.
func (h *Handler) MountEventRoutes(r chi.Router, authn func(http.Handler) http.Handler, authz *middleware.Authorizer) {
	eventIDExtractor := func(req *http.Request) (uuid.UUID, error) {
		return httputil.ParseUUIDParam(req, "id")
	}

	r.With(authn).Post("/{id}/register", h.registerEvent)
	r.With(authn).Delete("/{id}/register", h.cancelRegistration)
	r.With(authn, authz.CanManageEvent(eventIDExtractor)).Get("/{id}/registrations", h.listEventRegistrations)
	r.With(authn, authz.CanManageEvent(eventIDExtractor)).Get("/{id}/registrations/{registrationId}/responses", h.getRegistrationResponses)
	r.With(authn).Get("/{id}/my-registration", h.getMyRegistrationStatus)
}

// MountUserRoutes registers /v1/users/me/registrations before /v1/users subrouter mount.
func (h *Handler) MountUserRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	r.With(authn).Get("/v1/users/me/registrations", h.getMyRegistrations)
}

// FormResponseInput represents a single registration form field answer.
type FormResponseInput struct {
	FieldDefinitionID string `json:"fieldDefinitionId"`
	Value             string `json:"value"`
}

func (h *Handler) registerEvent(w http.ResponseWriter, r *http.Request) {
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
		Responses []FormResponseInput `json:"responses"`
	}
	if r.ContentLength > 0 {
		if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
			httputil.HandleError(w, dErr)
			return
		}
	}

	ctx := r.Context()
	var regResult json.RawMessage
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		if eErr := ValidateRegistrationEligibility(ctx, tx, q, uid, eventID); eErr != nil {
			return eErr
		}
		if vErr := ValidateRegistrationResponses(ctx, tx, eventID, body.Responses); vErr != nil {
			return vErr
		}
		if qErr := tx.QueryRow(ctx, `SELECT register_event($1::uuid)`, eventID).Scan(&regResult); qErr != nil {
			return qErr
		}
		if len(body.Responses) > 0 {
			var regID uuid.UUID
			if rErr := tx.QueryRow(ctx, `SELECT id FROM event_registrations WHERE event_id = $1 AND user_id = $2 AND deleted_at IS NULL LIMIT 1`, eventID, uid).Scan(&regID); rErr == nil {
				if sErr := SaveRegistrationResponses(ctx, tx, uid, regID, body.Responses); sErr != nil {
					return sErr
				}
			} else if !errors.Is(rErr, pgx.ErrNoRows) {
				return rErr
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var out any
	if uErr := json.Unmarshal(regResult, &out); uErr != nil {
		httputil.WriteJSON(w, http.StatusCreated, regResult)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, out)
}

func (h *Handler) cancelRegistration(w http.ResponseWriter, r *http.Request) {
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
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var regID uuid.UUID
		var teamID pgtype.UUID
		qErr := tx.QueryRow(ctx, `
			SELECT id, team_id
			FROM event_registrations
			WHERE event_id = $1 AND user_id = $2 AND deleted_at IS NULL
			LIMIT 1
		`, eventID, uid).Scan(&regID, &teamID)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Registration not found")
		}
		if qErr != nil {
			return qErr
		}
		if teamID.Valid {
			return httputil.BadRequest("Cannot cancel individual registration for a team event. Please leave or manage your team.")
		}

		var promoted []uuid.UUID
		if cErr := tx.QueryRow(ctx, `SELECT cancel_registration($1::uuid, $2::uuid)`, eventID, uid).Scan(&promoted); cErr != nil {
			return cErr
		}
		for _, promotedUID := range promoted {
			if nErr := notifications.Enqueue(ctx, tx, notifications.EnqueueParams{
				UserID:            promotedUID,
				Type:              "WAITLIST_PROMOTED",
				Title:             "You are off the waitlist!",
				Body:              "A spot opened up and you are now registered.",
				PreferenceGate:    "push_enabled",
				IdempotencyString: "WAITLIST_PROMOTED:" + promotedUID.String() + ":" + eventID.String(),
				Metadata: map[string]any{
					"schema_version": 1,
					"routing": map[string]any{
						"target":   "event_details",
						"fallback": "/events",
						"params":   map[string]any{"id": eventID.String()},
					},
					"entity_ids": map[string]any{"event_id": eventID.String()},
				},
			}); nErr != nil {
				return nErr
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) listEventRegistrations(w http.ResponseWriter, r *http.Request) {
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
	limit := httputil.ParseLimit(r, 20, 100)
	cursorStr := strings.TrimSpace(r.URL.Query().Get("cursor"))
	filterStatus := strings.TrimSpace(r.URL.Query().Get("filter_status"))

	var cursorID pgtype.UUID
	if cursorStr != "" {
		cid, pErr := uuid.Parse(cursorStr)
		if pErr != nil {
			httputil.HandleError(w, httputil.BadRequest("invalid cursor"))
			return
		}
		cursorID = pgtype.UUID{Bytes: cid, Valid: true}
	}

	ctx := r.Context()
	var items []map[string]any
	var hasMore bool
	var nextCursor any

	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var cursorRegAt pgtype.Timestamptz
		if cursorID.Valid {
			cErr := tx.QueryRow(ctx, `SELECT registered_at FROM event_registrations WHERE id = $1 AND event_id = $2 AND deleted_at IS NULL`, cursorID.Bytes, eventID).Scan(&cursorRegAt)
			if cErr != nil && !errors.Is(cErr, pgx.ErrNoRows) {
				return cErr
			}
		}

		query := `
			SELECT er.id, er.event_id, er.user_id, er.team_id, er.registration_status::text, er.registered_at,
				u.full_name, u.email, u.global_role::text
			FROM event_registrations er
			JOIN users u ON u.id = er.user_id
			WHERE er.event_id = $1 AND er.deleted_at IS NULL
		`
		args := []any{eventID}
		idx := 2
		if filterStatus != "" {
			query += ` AND er.registration_status::text = $` + strconv.Itoa(idx)
			args = append(args, filterStatus)
			idx++
		}
		if cursorID.Valid && cursorRegAt.Valid {
			query += ` AND (er.registered_at < $` + strconv.Itoa(idx) + ` OR (er.registered_at = $` + strconv.Itoa(idx) + ` AND er.id > $` + strconv.Itoa(idx+1) + `))`
			args = append(args, cursorRegAt.Time, cursorID.Bytes)
			idx += 2
		}
		query += ` ORDER BY er.registered_at DESC, er.id ASC LIMIT $` + strconv.Itoa(idx)
		args = append(args, limit+1)

		rows, qErr := tx.Query(ctx, query, args...)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()

		items = make([]map[string]any, 0, limit)
		for rows.Next() {
			var id, eid, regUID uuid.UUID
			var teamID pgtype.UUID
			var status, fullName, email, globalRole string
			var regAt time.Time
			if sErr := rows.Scan(&id, &eid, &regUID, &teamID, &status, &regAt, &fullName, &email, &globalRole); sErr != nil {
				return sErr
			}
			var tID any
			if teamID.Valid {
				tID = teamID.String()
			}
			items = append(items, map[string]any{
				"id":                 id.String(),
				"eventId":            eid.String(),
				"userId":             regUID.String(),
				"teamId":             tID,
				"registrationStatus": status,
				"registeredAt":       regAt.UTC().Format(time.RFC3339Nano),
				"user": map[string]any{
					"id":         regUID.String(),
					"fullName":   fullName,
					"email":      email,
					"globalRole": globalRole,
				},
			})
		}
		if rErr := rows.Err(); rErr != nil {
			return rErr
		}
		if len(items) > limit {
			hasMore = true
			items = items[:limit]
			nextCursor = items[len(items)-1]["id"]
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"data": items,
		"pagination": map[string]any{
			"next_cursor": nextCursor,
			"has_more":    hasMore,
		},
	})
}

func (h *Handler) getRegistrationResponses(w http.ResponseWriter, r *http.Request) {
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
	regID, err := httputil.ParseUUIDParam(r, "registrationId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	ctx := r.Context()
	var items []map[string]any
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var exists bool
		if qErr := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM event_registrations WHERE id = $1 AND event_id = $2 AND deleted_at IS NULL)`, regID, eventID).Scan(&exists); qErr != nil {
			return qErr
		}
		if !exists {
			return httputil.NotFound("Registration not found")
		}
		rows, qErr := tx.Query(ctx, `
			SELECT r.id, r.event_registration_id, r.field_definition_id, r.value, r.created_at,
				fd.key, fd.label, fd.field_type::text
			FROM event_registration_responses r
			JOIN field_definitions fd ON fd.id = r.field_definition_id
			WHERE r.event_registration_id = $1
			ORDER BY r.created_at ASC
		`, regID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		items = make([]map[string]any, 0)
		for rows.Next() {
			var id, erID, fdID uuid.UUID
			var val, key, label, ftype string
			var createdAt time.Time
			if sErr := rows.Scan(&id, &erID, &fdID, &val, &createdAt, &key, &label, &ftype); sErr != nil {
				return sErr
			}
			items = append(items, map[string]any{
				"id":                  id.String(),
				"eventRegistrationId": erID.String(),
				"fieldDefinitionId":   fdID.String(),
				"value":               val,
				"createdAt":           createdAt.UTC().Format(time.RFC3339Nano),
				"fieldDefinition": map[string]any{
					"id":        fdID.String(),
					"key":       key,
					"label":     label,
					"fieldType": ftype,
				},
			})
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) getMyRegistrations(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var items []map[string]any
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		rows, qErr := tx.Query(ctx, `
			WITH mine AS (
                SELECT id, event_id, user_id, team_id, registration_status, registered_at
                FROM event_registrations WHERE user_id = $1 AND deleted_at IS NULL
            )
            SELECT er.id, er.event_id, er.user_id, er.team_id,
                CASE WHEN t.status = 'FORMING' THEN 'FORMING' ELSE er.registration_status::text END, er.registered_at,
				e.title, e.slug, e.start_time, e.end_time, e.state::text, e.location_name, e.event_type::text, COALESCE(e.metadata->>'banner_url', e.metadata->>'bannerUrl'),
                CASE WHEN t.id IS NOT NULL THEN jsonb_build_object(
                   'id',t.id,'name',t.name,'leaderId',t.leader_id,'status',t.status,'memberCount',cnt.member_count
                ) END
            FROM mine er
			JOIN events e ON e.id = er.event_id
			LEFT JOIN teams t ON t.id = er.team_id AND t.deleted_at IS NULL AND er.registration_status <> 'CANCELLED'
            LEFT JOIN public.get_team_member_counts(ARRAY(SELECT team_id FROM mine WHERE team_id IS NOT NULL)) cnt
                ON cnt.team_id = t.id
			ORDER BY er.registered_at DESC
		`, uid)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		items = make([]map[string]any, 0)
		for rows.Next() {
			var id, eid, ruid uuid.UUID
			var teamID pgtype.UUID
			var status, title, state string
			var slug, loc pgtype.Text
			var regAt, st, et time.Time
			var team json.RawMessage
			var eventType string
			var banner *string
			if sErr := rows.Scan(&id, &eid, &ruid, &teamID, &status, &regAt, &title, &slug, &st, &et, &state, &loc, &eventType, &banner, &team); sErr != nil {
				return sErr
			}
			var tID, sVal, lVal any
			if teamID.Valid {
				tID = teamID.String()
			}
			if slug.Valid {
				sVal = slug.String
			}
			if loc.Valid {
				lVal = loc.String
			}
			items = append(items, map[string]any{
				"id":                 id.String(),
				"eventId":            eid.String(),
				"userId":             ruid.String(),
				"teamId":             tID,
				"team":               team,
				"registrationStatus": status,
				"registeredAt":       regAt.UTC().Format(time.RFC3339Nano),
				"event": map[string]any{
					"id":           eid.String(),
					"title":        title,
					"slug":         sVal,
					"startTime":    st.UTC().Format(time.RFC3339Nano),
					"endTime":      et.UTC().Format(time.RFC3339Nano),
					"state":        state,
					"locationName": lVal,
					"eventType":    eventType,
					"metadata":     map[string]*string{"banner_url": banner},
				},
			})
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, items)
}

func (h *Handler) getMyRegistrationStatus(w http.ResponseWriter, r *http.Request) {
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
	var resp struct {
		Status           string     `json:"status"`
		TeamID           *uuid.UUID `json:"team_id,omitempty"`
		WaitlistPosition *int       `json:"waitlist_position,omitempty"`
	}
	err = database.WithUserContextReadOnlyTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var canRank bool
		qErr := tx.QueryRow(ctx, `
            SELECT CASE WHEN t.status = 'FORMING' THEN 'FORMING'
                        ELSE COALESCE(er.registration_status::text, 'NOT_REGISTERED') END,
                   er.team_id,
                   CASE WHEN er.registration_status = 'WAITLISTED' AND e.fest_id IS NOT NULL THEN er.waitlist_position END,
                   e.fest_id IS NULL AND to_regprocedure('public.campus_my_waitlist_position(uuid)') IS NOT NULL
            FROM events e
            LEFT JOIN event_registrations er ON er.event_id = e.id AND er.user_id = $2 AND er.deleted_at IS NULL
            LEFT JOIN teams t ON t.id = er.team_id AND t.deleted_at IS NULL AND er.registration_status <> 'CANCELLED'
            WHERE e.id = $1 AND e.deleted_at IS NULL
        `, eventID, uid).Scan(&resp.Status, &resp.TeamID, &resp.WaitlistPosition, &canRank)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Event not found")
		}
		if qErr != nil {
			return fmt.Errorf("read registration status: %w", qErr)
		}
		if resp.Status == "NOT_REGISTERED" || resp.Status == "CANCELLED" {
			var fallbackTeamID uuid.UUID
			var fallbackTeamStatus string
			if tErr := tx.QueryRow(ctx, `
				SELECT id, status::text
				FROM teams
				WHERE event_id = $1 AND leader_id = $2 AND deleted_at IS NULL AND status != 'CANCELLED'
				ORDER BY created_at DESC, id DESC
				LIMIT 1
			`, eventID, uid).Scan(&fallbackTeamID, &fallbackTeamStatus); tErr == nil {
				resp.Status = fallbackTeamStatus
				resp.TeamID = &fallbackTeamID
			}
		}
		// During a rolling migration an unavailable position must not block membership reads.
		if resp.Status == "WAITLISTED" && canRank {
			if err := tx.QueryRow(ctx, `SELECT public.campus_my_waitlist_position($1)`, eventID).Scan(&resp.WaitlistPosition); err != nil {
				return fmt.Errorf("read waitlist position: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, resp)
}

// ValidateRegistrationEligibility verifies the user account is active, Google-linked, and not an admin for the event.
func ValidateRegistrationEligibility(ctx context.Context, tx pgx.Tx, _ *sqlc.Queries, uid, eventID uuid.UUID) error {
	var email, googleSub, globalRole string
	var deletedAt pgtype.Timestamptz
	if err := tx.QueryRow(ctx, `SELECT email, COALESCE(google_sub, ''), global_role::text, deleted_at FROM users WHERE id = $1`, uid).Scan(&email, &googleSub, &globalRole, &deletedAt); err != nil {
		return httputil.Forbidden("Verified user account required")
	}
	if deletedAt.Valid || email == "" || googleSub == "" {
		return httputil.Forbidden("Verified user account required")
	}
	if globalRole == "PLATFORM_ADMIN" || globalRole == "FACULTY_ADMIN" {
		return httputil.Forbidden("Administrator accounts cannot register for events")
	}
	var isClubAdmin bool
	if qErr := tx.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1
			FROM club_memberships cm
			JOIN event_clubs ec ON ec.club_id = cm.club_id
			WHERE cm.user_id = $1
			  AND ec.event_id = $2
			  AND cm.deleted_at IS NULL
			  AND cm.role = 'CLUB_ADMIN'
		)
	`, uid, eventID).Scan(&isClubAdmin); qErr != nil {
		return qErr
	}
	if isClubAdmin {
		return httputil.Forbidden("Administrator accounts cannot register for events")
	}
	return nil
}

// ValidateRegistrationResponses validates submitted form responses against the event's active registration form fields.
func ValidateRegistrationResponses(ctx context.Context, tx pgx.Tx, eventID uuid.UUID, responses []FormResponseInput) error {
	return ValidateFormResponses(ctx, tx, eventID, nil, responses)
}

// ValidateFormResponses limits answers to one form. A nil form ID denotes registration.
func ValidateFormResponses(ctx context.Context, tx pgx.Tx, eventID uuid.UUID, formID *uuid.UUID, responses []FormResponseInput) error {
	rows, err := tx.Query(ctx, `
		SELECT eff.field_definition_id, eff.is_required, fd.field_type::text, COALESCE(fd.options::text, ''), fd.label
		FROM event_form_fields eff
		JOIN field_definitions fd ON fd.id = eff.field_definition_id
		WHERE eff.event_id = $1 AND eff.form_id IS NOT DISTINCT FROM $2::uuid
	`, eventID, formID)
	if err != nil {
		return err
	}
	defer rows.Close()

	type fieldMeta struct {
		required  bool
		fieldType string
		options   []string
		label     string
	}
	allowed := make(map[uuid.UUID]fieldMeta, len(responses))
	for rows.Next() {
		var fdID uuid.UUID
		var req bool
		var ftype, optsRaw, label string
		if sErr := rows.Scan(&fdID, &req, &ftype, &optsRaw, &label); sErr != nil {
			return sErr
		}
		var opts []string
		if optsRaw != "" {
			if err := json.Unmarshal([]byte(optsRaw), &opts); err != nil {
				return fmt.Errorf("decode registration options: %w", err)
			}
		}
		allowed[fdID] = fieldMeta{required: req, fieldType: ftype, options: opts, label: label}
	}
	if rErr := rows.Err(); rErr != nil {
		return rErr
	}

	provided := make(map[uuid.UUID]string, len(responses))
	for _, resp := range responses {
		fdID, pErr := uuid.Parse(resp.FieldDefinitionID)
		if pErr != nil {
			return httputil.BadRequest("Invalid fieldDefinitionId")
		}
		if _, duplicate := provided[fdID]; duplicate {
			return httputil.BadRequest("Duplicate field response")
		}
		meta, ok := allowed[fdID]
		if !ok {
			return httputil.BadRequest("This field is not part of the selected form")
		}
		if !meta.required && strings.TrimSpace(resp.Value) == "[]" && meta.fieldType == "MULTI_SELECT" {
			provided[fdID] = ""
			continue
		}
		if vErr := validateFieldValue(meta.fieldType, meta.options, meta.label, resp.Value); vErr != nil {
			return vErr
		}
		provided[fdID] = resp.Value
	}

	missing := make([]string, 0, len(allowed))
	for fdID, meta := range allowed {
		if !meta.required {
			continue
		}
		val, ok := provided[fdID]
		trimmed := strings.TrimSpace(val)
		if !ok || trimmed == "" || trimmed == "[]" {
			missing = append(missing, meta.label)
		}
	}
	if len(missing) > 0 {
		slices.Sort(missing)
		return httputil.BadRequest("Missing required fields: " + strings.Join(missing, ", "))
	}
	return nil
}

func validateFieldValue(fieldType string, options []string, label, value string) error {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return nil
	}
	if utf8.RuneCountInString(trimmed) > 2000 {
		return httputil.BadRequest(label + " is too long")
	}
	switch fieldType {
	case "EMAIL":
		addr, err := mail.ParseAddress(trimmed)
		_, domain, hasDomain := strings.Cut(trimmed, "@")
		if err != nil || addr.Address != trimmed || !hasDomain || !strings.Contains(domain, ".") {
			return httputil.BadRequest(label + " must be a valid email address")
		}
	case "PHONE":
		digits := 0
		for i, c := range trimmed {
			switch {
			case c >= '0' && c <= '9':
				digits++
			case strings.ContainsRune(" ().-", c) || (i == 0 && c == '+'):
			default:
				return httputil.BadRequest(label + " must be a valid phone number")
			}
		}
		if digits < 7 || digits > 15 || len(trimmed) > 25 {
			return httputil.BadRequest(label + " must be a valid phone number")
		}
	case "NUMBER":
		if n, err := strconv.ParseFloat(trimmed, 64); err != nil || math.IsNaN(n) || math.IsInf(n, 0) {
			return httputil.BadRequest(label + " must be a valid number")
		}
	case "URL":
		u, err := url.ParseRequestURI(trimmed)
		if err != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") {
			return httputil.BadRequest(label + " must be a valid HTTP/HTTPS URL")
		}
	case "BOOLEAN":
		if trimmed != "true" && trimmed != "false" {
			return httputil.BadRequest(label + " must be true or false")
		}
	case "SELECT", "RADIO":
		if len(options) > 0 && !slices.Contains(options, value) {
			return httputil.BadRequest(label + " has an invalid selection")
		}
	case "MULTI_SELECT", "MULTISELECT":
		var selected []string
		if err := json.Unmarshal([]byte(trimmed), &selected); err != nil || len(selected) == 0 {
			return httputil.BadRequest(label + " must be a non-empty selection")
		}
		for _, s := range selected {
			if strings.TrimSpace(s) == "" || (len(options) > 0 && !slices.Contains(options, s)) {
				return httputil.BadRequest(label + " contains an invalid selection")
			}
		}
	}
	return nil
}

// SaveRegistrationResponses persists validated form responses and updates student profile values.
func SaveRegistrationResponses(ctx context.Context, tx pgx.Tx, uid, regID uuid.UUID, responses []FormResponseInput) error {
	if len(responses) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(responses))
	values := make([]string, 0, len(responses))
	for _, r := range responses {
		id, err := uuid.Parse(r.FieldDefinitionID)
		if err != nil {
			return httputil.BadRequest("Invalid fieldDefinitionId")
		}
		ids = append(ids, id)
		values = append(values, r.Value)
	}
	_, err := tx.Exec(ctx, `
        WITH answers AS (
            SELECT * FROM unnest($2::uuid[], $3::text[]) AS a(field_id, value)
        ), saved AS (
            INSERT INTO event_registration_responses (id,event_registration_id,form_id,field_definition_id,value,created_at)
            SELECT gen_random_uuid(),$1,NULL,field_id,value,now() FROM answers
            ON CONFLICT (event_registration_id,field_definition_id) WHERE form_id IS NULL
            DO UPDATE SET value = EXCLUDED.value
        )
        INSERT INTO student_profile_values (id,user_id,field_definition_id,value,updated_at)
        SELECT gen_random_uuid(),$4,a.field_id,a.value,now()
        FROM answers a JOIN field_definitions f ON f.id = a.field_id WHERE f.is_reusable
        ON CONFLICT (user_id,field_definition_id)
        DO UPDATE SET value = EXCLUDED.value, updated_at = now()
    `, regID, ids, values, uid)
	if err != nil {
		return fmt.Errorf("save registration answers: %w", err)
	}
	return nil
}
