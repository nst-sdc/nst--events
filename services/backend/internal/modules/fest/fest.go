// Package fest implements Tekron fest, event lifecycle, staff roster, and app-config endpoints.
package fest

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

type cacheEntry struct {
	expiresAt time.Time
	payload   []byte
}

// Handler serves /v1/app-config, /v1/fests/*, /v1/events/{id}/live, and /v1/staff/* endpoints.
type Handler struct {
	pool *database.AppPool
	cfg  config.Config

	mu        sync.RWMutex
	festCache map[string]cacheEntry
	liveCache map[uuid.UUID]cacheEntry
}

// NewHandler constructs a fest Handler with bounded in-memory read caches.
func NewHandler(pool *database.AppPool, cfg config.Config) *Handler {
	return &Handler{
		pool:      pool,
		cfg:       cfg,
		festCache: make(map[string]cacheEntry, 4),
		liveCache: make(map[uuid.UUID]cacheEntry, 32),
	}
}

// MountPublicRoutes mounts unauthenticated/optional-auth fest endpoints under /v1.
func (h *Handler) MountPublicRoutes(r chi.Router, optAuthn func(http.Handler) http.Handler) {
	r.Get("/app-config", h.getAppConfig)
	r.With(optAuthn).Get("/fests/{slug}", h.getFestBySlug)
	r.With(optAuthn).Get("/fests/{slug}/events", h.listFestEvents)
	r.With(optAuthn).Get("/fests/{slug}/events/{eventSlug}", h.getFestEventBySlug)
	r.Get("/tekron/events/{id}/live", h.getEventLive)
}

// MountStaffRoutes mounts fest staff endpoints under /v1/staff.
func (h *Handler) MountStaffRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	r.Route("/staff", func(sr chi.Router) {
		sr.Use(authn)
		sr.Get("/workspace", h.workspace)
		sr.Get("/search", h.searchStaff)
		sr.Get("/me/roles", h.getMyFestRoles)
		sr.Get("/operations", h.operations)
		sr.Get("/events/{id}/desk", h.eventDesk)
		sr.Post("/events/{id}/desk", h.eventDesk)
		sr.Get("/sessions", h.staffSessions)
		sr.Delete("/sessions/{id}", h.staffSessions)
		sr.Post("/operations", h.operations)
		sr.Patch("/operations/{id}", h.operations)
		sr.Get("/roster", h.listRoster)
		sr.Post("/roster", h.upsertRosterMember)
		sr.Get("/roster/{id}", h.previewRoster)
		sr.Patch("/roster/{id}", h.changeRoster)
		sr.Delete("/roster/{id}", h.removeRosterMember)
		sr.Get("/departments", h.listDepartments)
		sr.Post("/departments", h.createDepartment)
		sr.Get("/events", h.listStaffEvents)
		sr.Post("/events", h.blockEventContentMutation)
		sr.Get("/events/{id}", h.getStaffEvent)
		sr.Patch("/events/{id}", h.blockEventContentMutation)
		sr.Patch("/events/{id}/timings", h.updateEventTimings)
		sr.Get("/events/{id}/staff", h.listEventStaff)
		sr.Post("/events/{id}/staff", h.assignEventStaff)
		sr.Delete("/events/{id}/staff/{userId}", h.revokeEventStaff)
		sr.Post("/events/{id}/publish", h.blockEventContentMutation)
		sr.Post("/events/{id}/unpublish", h.blockEventContentMutation)
		sr.Post("/events/{id}/end", h.blockEventContentMutation)
		sr.Post("/events/{id}/cancel", h.blockEventContentMutation)
		sr.Get("/audit-logs", h.listStaffAuditLogs)
		sr.Get("/refunds", h.listStaffRefunds)
		sr.Get("/src/overview", h.getSRCOverview)
		sr.Get("/head/overview", h.getHeadOverview)
		sr.Get("/subhead/overview", h.getSubheadOverview)
		sr.Get("/volunteer/overview", h.getVolunteerOverview)

		sr.Get("/fests/{slug}/cms", h.getStaffCMS)
		sr.Post("/fests/{slug}/sponsors", h.createSponsor)
		sr.Patch("/sponsors/{id}", h.updateSponsor)
		sr.Delete("/sponsors/{id}", h.deleteSponsor)
		sr.Post("/fests/{slug}/schedule", h.createScheduleItem)
		sr.Patch("/schedule/{id}", h.updateScheduleItem)
		sr.Delete("/schedule/{id}", h.deleteScheduleItem)
		sr.Post("/fests/{slug}/faqs", h.createFAQItem)
		sr.Patch("/faqs/{id}", h.updateFAQItem)
		sr.Delete("/faqs/{id}", h.deleteFAQItem)
	})
}

func (h *Handler) getAppConfig(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	resp := map[string]any{
		"tekronMode":    h.cfg.TekronModeDefault,
		"festSlug":      "tekron",
		"minAppVersion": h.cfg.MinAppVersion,
		"paymentsMode":  h.cfg.PaymentsMode,
		"termsVersion":  1,
		"theme": map[string]string{
			"primary":    "#2563EB",
			"background": "#09090B",
			"surface":    "#18181B",
		},
	}
	if h.pool != nil {
		_ = database.WithSystemTx(ctx, h.pool, func(_ pgx.Tx, q *sqlc.Queries) error {
			row, err := q.GetAppConfigByKey(ctx, "tekron")
			if err == nil && len(row.Value) > 0 {
				var dbCfg map[string]any
				if json.Unmarshal(row.Value, &dbCfg) == nil {
					for k, v := range dbCfg {
						resp[k] = v
					}
				}
			}
			return nil
		})
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	httputil.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) getFestBySlug(w http.ResponseWriter, r *http.Request) {
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	if slug == "" {
		httputil.HandleError(w, httputil.BadRequest("Fest slug is required"))
		return
	}

	h.mu.RLock()
	cached, ok := h.festCache[slug]
	h.mu.RUnlock()
	if ok && time.Now().Before(cached.expiresAt) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "public, max-age=15")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(cached.payload)
		return
	}

	ctx := r.Context()
	var payload map[string]any
	err := database.WithSystemTx(ctx, h.pool, func(_ pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, slug)
		if errors.Is(fErr, pgx.ErrNoRows) {
			return httputil.NotFound("Fest not found")
		}
		if fErr != nil {
			return fErr
		}
		depts, err := q.ListFestDepartments(ctx, f.ID)
		if err != nil {
			return fmt.Errorf("list fest departments: %w", err)
		}
		sponsors, err := q.ListFestSponsors(ctx, f.ID)
		if err != nil {
			return fmt.Errorf("list fest sponsors: %w", err)
		}
		schedule, err := q.ListFestSchedule(ctx, f.ID)
		if err != nil {
			return fmt.Errorf("list fest schedule: %w", err)
		}
		faqs, err := q.ListFestFAQs(ctx, f.ID)
		if err != nil {
			return fmt.Errorf("list fest faqs: %w", err)
		}
		payload = map[string]any{
			"fest":        f,
			"departments": depts,
			"sponsors":    sponsors,
			"schedule":    schedule,
			"faqs":        faqs,
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	encoded, mErr := json.Marshal(payload)
	if mErr != nil {
		httputil.HandleError(w, mErr)
		return
	}
	h.mu.Lock()
	h.festCache[slug] = cacheEntry{expiresAt: time.Now().Add(15 * time.Second), payload: encoded}
	h.mu.Unlock()

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=15")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(encoded)
}

func (h *Handler) listFestEvents(w http.ResponseWriter, r *http.Request) {
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	ctx := r.Context()
	var out []sqlc.ListFestEventsRow
	err := database.WithSystemTx(ctx, h.pool, func(_ pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, slug)
		if errors.Is(fErr, pgx.ErrNoRows) {
			return httputil.NotFound("Fest not found")
		}
		if fErr != nil {
			return fErr
		}
		rows, lErr := q.ListFestEvents(ctx, pgtype.UUID{Bytes: f.ID, Valid: true})
		if lErr != nil {
			return lErr
		}
		out = make([]sqlc.ListFestEventsRow, 0, len(rows))
		for _, ev := range rows {
			if !ev.FestVisibility.Valid || ev.FestVisibility.TekronEventVisibility == sqlc.TekronEventVisibilityHIDDEN {
				continue
			}
			out = append(out, ev)
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=15")
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"events": out})
}

func (h *Handler) getFestEventBySlug(w http.ResponseWriter, r *http.Request) {
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	eventSlug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "eventSlug")))
	ctx := r.Context()
	uid, hasUser := middleware.UserIDFromContext(ctx)

	var ev sqlc.GetFestEventBySlugRow
	var isStaffPreview bool
	err := database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, slug)
		if errors.Is(fErr, pgx.ErrNoRows) {
			return httputil.NotFound("Fest not found")
		}
		if fErr != nil {
			return fErr
		}
		row, eErr := q.GetFestEventBySlug(ctx, sqlc.GetFestEventBySlugParams{
			FestID: pgtype.UUID{Bytes: f.ID, Valid: true},
			Slug:   pgtype.Text{String: eventSlug, Valid: true},
		})
		if errors.Is(eErr, pgx.ErrNoRows) {
			return httputil.NotFound("Event not found")
		}
		if eErr != nil {
			return eErr
		}
		if !row.FestVisibility.Valid || row.FestVisibility.TekronEventVisibility == sqlc.TekronEventVisibilityHIDDEN {
			if !hasUser || !h.canManageFestEvent(ctx, tx, q, uid, row.ID) {
				return httputil.NotFound("Event not found")
			}
			isStaffPreview = true
		}
		ev = row
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"event": ev, "preview": isStaffPreview})
}

func (h *Handler) getEventLive(w http.ResponseWriter, r *http.Request) {
	eventID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	h.mu.RLock()
	cached, ok := h.liveCache[eventID]
	h.mu.RUnlock()
	if ok && time.Now().Before(cached.expiresAt) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(cached.payload)
		return
	}

	ctx := r.Context()
	var (
		live               sqlc.GetEventLiveStatusRow
		regType            string
		activeTeams        int32
		activeParticipants int32
	)
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, q *sqlc.Queries) error {
		row, qErr := q.GetEventLiveStatus(ctx, eventID)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Event not found")
		}
		if qErr != nil {
			return qErr
		}
		live = row
		if tErr := tx.QueryRow(ctx, `
			SELECT registration_type::text,
			       public.tekron_event_active_team_count($1),
			       public.tekron_event_active_seat_count($1)
			FROM events
			WHERE id = $1 AND deleted_at IS NULL
		`, eventID).Scan(&regType, &activeTeams, &activeParticipants); tErr != nil {
			return tErr
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	var seatsLeft *int32
	var teamsLeft *int32
	var participantsLeft *int32
	if strings.EqualFold(regType, "TEAM") {
		if live.MaxCapacity.Valid {
			rem := live.MaxCapacity.Int32 - activeTeams
			if rem < 0 {
				rem = 0
			}
			seatsLeft = &rem
			teamsLeft = &rem
		}
		if live.MaxParticipants.Valid {
			rem := live.MaxParticipants.Int32 - activeParticipants
			if rem < 0 {
				rem = 0
			}
			participantsLeft = &rem
		}
	} else {
		var rem int32
		hasCap := false
		if live.MaxCapacity.Valid {
			rem = live.MaxCapacity.Int32 - activeParticipants
			hasCap = true
		}
		if live.MaxParticipants.Valid {
			pRem := live.MaxParticipants.Int32 - activeParticipants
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
	}
	payload, mErr := json.Marshal(map[string]any{
		"eventId":            live.ID,
		"visibility":         live.FestVisibility,
		"registrationState":  live.RegistrationState,
		"registrationType":   regType,
		"maxCapacity":        live.MaxCapacity,
		"maxParticipants":    live.MaxParticipants,
		"registrationCount":  live.RegistrationCount,
		"activeTeams":        activeTeams,
		"activeParticipants": activeParticipants,
		"seatsLeft":          seatsLeft,
		"teamsLeft":          teamsLeft,
		"participantsLeft":   participantsLeft,
		"isPaid":             live.IsPaid,
		"pricePaise":         live.PricePaise,
		"paymentsMode":       h.cfg.PaymentsMode,
	})
	if mErr != nil {
		httputil.HandleError(w, mErr)
		return
	}

	h.mu.Lock()
	h.liveCache[eventID] = cacheEntry{expiresAt: time.Now().Add(2 * time.Second), payload: payload}
	h.mu.Unlock()

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(payload)
}

func (h *Handler) canManageFestEvent(ctx context.Context, tx pgx.Tx, _ *sqlc.Queries, userID, eventID uuid.UUID) bool {
	allowed, err := middleware.CanManageFestEvent(ctx, tx, userID, eventID)
	return err == nil && allowed
}

func (h *Handler) requireSRC(ctx context.Context, tx pgx.Tx, _ *sqlc.Queries, userID, festID uuid.UUID) error {
	allowed, err := middleware.IsFestSRC(ctx, tx, userID, festID)
	if err != nil {
		return err
	}
	if !allowed {
		return httputil.Forbidden("SRC role required")
	}
	return nil
}

// staffRoleScope keeps legacy callers unfiltered and scopes both memberships
// and assignment-derived permissions when a festival is selected.
func staffRoleScope(rows []sqlc.ListUserFestRolesRow, subject festauthz.Subject, requested *uuid.UUID) ([]sqlc.ListUserFestRolesRow, map[string]bool) {
	var festID uuid.UUID
	if requested != nil {
		festID = *requested
		roles := make([]sqlc.ListUserFestRolesRow, 0, len(rows))
		for _, row := range rows {
			if row.FestID == festID {
				roles = append(roles, row)
			}
		}
		rows = roles
	} else if len(rows) > 0 {
		festID = rows[0].FestID
	}
	return rows, festauthz.CapabilitySnapshot(subject, festID)
}

func (h *Handler) getMyFestRoles(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	requested, err := parseOptionalFestID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if requested != nil && *requested == uuid.Nil {
		httputil.HandleError(w, httputil.BadRequest("Valid festId is required"))
		return
	}
	ctx := r.Context()
	var roles []sqlc.ListUserFestRolesRow
	var isPlatformAdmin bool
	var capabilities map[string]bool
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		u, uErr := q.GetUserByID(ctx, uid)
		if uErr == nil && u.GlobalRole == sqlc.GlobalRolePLATFORMADMIN {
			isPlatformAdmin = true
		}
		rows, rErr := q.ListUserFestRoles(ctx, pgtype.UUID{Bytes: uid, Valid: true})
		if rErr != nil {
			return rErr
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		roles, capabilities = staffRoleScope(rows, subj, requested)
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"isPlatformAdmin": isPlatformAdmin,
		"roles":           roles,
		"capabilities":    capabilities,
	})
}

func (h *Handler) listRoster(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	festID, err := uuid.Parse(strings.TrimSpace(r.URL.Query().Get("festId")))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid festId is required"))
		return
	}

	type rosterMember struct {
		Revision       string     `json:"revision"`
		ID             uuid.UUID  `json:"id"`
		FestID         uuid.UUID  `json:"festId"`
		Email          string     `json:"email"`
		UserID         *uuid.UUID `json:"userId"`
		FestRole       string     `json:"festRole"`
		DepartmentID   *uuid.UUID `json:"departmentId"`
		DepartmentName *string    `json:"departmentName"`
		FullName       *string    `json:"fullName"`
		Phone          *string    `json:"phone"`
		PhoneVisible   bool       `json:"phoneVisible"`
		Active         bool       `json:"active"`
	}

	ctx := r.Context()
	var (
		scope     = "DEPARTMENT"
		canManage = false
		festRole  = ""
		deptIDs   = make([]uuid.UUID, 0, 2)
		deptNames = make([]string, 0, 2)
		members   = make([]rosterMember, 0, 32)
	)

	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		isSRC, sErr := middleware.IsFestSRC(ctx, tx, uid, festID)
		if sErr != nil {
			return sErr
		}
		if isSRC {
			scope = "FEST"
			canManage = true
			festRole = "SRC"
			rows, qErr := tx.Query(ctx, `
				SELECT fm.id, fm.fest_id, fm.email, fm.user_id, fm.fest_role::text,
				       fm.department_id, d.name, u.full_name,
				       public.tekron_roster_phone(fm.id),
				       fm.phone_visible, fm.active, fm.xmin::text
				FROM fest_members fm
				LEFT JOIN users u ON u.id = fm.user_id AND u.deleted_at IS NULL
				LEFT JOIN departments d ON d.id = fm.department_id

				WHERE fm.fest_id = $1
				ORDER BY fm.fest_role ASC, fm.email ASC
			`, festID)
			if qErr != nil {
				return qErr
			}
			defer rows.Close()
			for rows.Next() {
				var m rosterMember
				if scanErr := rows.Scan(&m.ID, &m.FestID, &m.Email, &m.UserID, &m.FestRole, &m.DepartmentID, &m.DepartmentName, &m.FullName, &m.Phone, &m.PhoneVisible, &m.Active, &m.Revision); scanErr != nil {
					return scanErr
				}
				members = append(members, m)
			}
			return rows.Err()
		}

		dRows, dErr := tx.Query(ctx, `
			SELECT fm.fest_role::text, fm.department_id, COALESCE(d.name, '')
			FROM fest_members fm
			JOIN departments d ON d.id = fm.department_id
			WHERE fm.fest_id = $1 AND fm.user_id = $2 AND fm.active = true
			  AND fm.fest_role IN ('HEAD', 'SUBHEAD') AND fm.department_id IS NOT NULL
			ORDER BY fm.fest_role ASC, d.name ASC
		`, festID, uid)
		if dErr != nil {
			return dErr
		}
		defer dRows.Close()
		for dRows.Next() {
			var roleName, dName string
			var dID uuid.UUID
			if scanErr := dRows.Scan(&roleName, &dID, &dName); scanErr != nil {
				return scanErr
			}
			if festRole == "" || roleName == "HEAD" {
				festRole = roleName
			}
			deptIDs = append(deptIDs, dID)
			if dName != "" {
				deptNames = append(deptNames, dName)
			}
		}
		if dRows.Err() != nil {
			return dRows.Err()
		}
		if len(deptIDs) == 0 {
			return httputil.Forbidden("Staff roster access requires SRC, HEAD, or SUBHEAD role")
		}

		deptIDStrs := make([]string, 0, len(deptIDs))
		for _, id := range deptIDs {
			deptIDStrs = append(deptIDStrs, id.String())
		}

		rows, qErr := tx.Query(ctx, `
			SELECT fm.id, fm.fest_id, fm.email, fm.user_id, fm.fest_role::text,
			       fm.department_id, d.name, u.full_name,
			       public.tekron_roster_phone(fm.id),
			       fm.phone_visible, fm.active, fm.xmin::text
			FROM fest_members fm
			LEFT JOIN users u ON u.id = fm.user_id AND u.deleted_at IS NULL
			LEFT JOIN departments d ON d.id = fm.department_id

			WHERE fm.fest_id = $1
			  AND fm.active = true
			  AND fm.department_id = ANY($2::uuid[])
			  AND fm.fest_role IN ('HEAD', 'SUBHEAD', 'VOLUNTEER')
			ORDER BY fm.fest_role ASC, fm.email ASC
		`, festID, deptIDStrs)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var m rosterMember
			if scanErr := rows.Scan(&m.ID, &m.FestID, &m.Email, &m.UserID, &m.FestRole, &m.DepartmentID, &m.DepartmentName, &m.FullName, &m.Phone, &m.PhoneVisible, &m.Active, &m.Revision); scanErr != nil {
				return scanErr
			}
			members = append(members, m)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"scope":           scope,
		"canManage":       canManage,
		"festRole":        festRole,
		"departmentIds":   deptIDs,
		"departmentNames": deptNames,
		"members":         members,
	})
}

func (h *Handler) upsertRosterMember(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		FestID       string  `json:"festId"`
		Email        string  `json:"email"`
		FestRole     string  `json:"festRole"`
		DepartmentID *string `json:"departmentId"`
		PhoneVisible *bool   `json:"phoneVisible"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	festID, pErr := uuid.Parse(body.FestID)
	if pErr != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid festId is required"))
		return
	}
	email := strings.ToLower(strings.TrimSpace(body.Email))
	if !strings.Contains(email, "@") {
		httputil.HandleError(w, httputil.BadRequest("Valid email is required"))
		return
	}
	var deptID pgtype.UUID
	if body.DepartmentID != nil && *body.DepartmentID != "" {
		parsed, dErr := uuid.Parse(*body.DepartmentID)
		if dErr != nil {
			httputil.HandleError(w, httputil.BadRequest("Invalid departmentId"))
			return
		}
		deptID = pgtype.UUID{Bytes: parsed, Valid: true}
	}
	phoneVis := true
	if body.PhoneVisible != nil {
		phoneVis = *body.PhoneVisible
	}
	ctx := r.Context()
	var created sqlc.UpsertFestMemberRow
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		if err := lockRoster(ctx, tx, festID); err != nil {
			return err
		}

		targetRole, ok := festauthz.NormalizeRole(strings.ToUpper(strings.TrimSpace(body.FestRole)))
		if !ok {
			return httputil.BadRequest("Unknown fest role")
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		var deptPtr *uuid.UUID
		if deptID.Valid {
			d := uuid.UUID(deptID.Bytes)
			deptPtr = &d
		}
		if !festauthz.CanAppointRole(subj, targetRole, festauthz.Target{FestID: festID, DepartmentID: deptPtr}) {
			return httputil.Forbidden("Insufficient permission to appoint this role in the target scope")
		}
		if deptPtr != nil {
			var valid bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM departments WHERE id=$1 AND fest_id=$2 AND NOT archived)`, deptPtr, festID).Scan(&valid); err != nil {
				return err
			}
			if !valid {
				return httputil.BadRequest("Department outside this fest")
			}
		}
		if !deptID.Valid && (targetRole == festauthz.RoleHEAD || targetRole == festauthz.RoleSUBHEAD) {
			return httputil.BadRequest("Department required")
		}
		if !deptID.Valid {
			var existing *uuid.UUID
			if err := tx.QueryRow(ctx, "SELECT (SELECT id FROM fest_members WHERE fest_id=$1 AND lower(email)=$2 AND fest_role=$3 AND department_id IS NULL ORDER BY active DESC,updated_at DESC LIMIT 1)", festID, email, string(targetRole)).Scan(&existing); err != nil {
				return err
			}
			if existing != nil {
				return tx.QueryRow(ctx, `UPDATE fest_members fm SET active=true,updated_at=clock_timestamp(),
					phone_visible=coalesce($2::boolean,fm.phone_visible)
					WHERE fm.id=$1 RETURNING id,fest_id,email,fest_role,department_id,active,user_id,phone_visible`, existing, body.PhoneVisible).Scan(&created.ID, &created.FestID, &created.Email, &created.FestRole, &created.DepartmentID, &created.Active, &created.UserID, &created.PhoneVisible)
			}
		}
		var uErr error
		created, uErr = q.UpsertFestMember(ctx, sqlc.UpsertFestMemberParams{
			FestID:       festID,
			Lower:        email,
			FestRole:     sqlc.FestRole(targetRole),
			DepartmentID: deptID,
			PhoneVisible: phoneVis,
		})
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, created)
}

func (h *Handler) removeRosterMember(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	memberID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	festID, err := uuid.Parse(strings.TrimSpace(r.URL.Query().Get("festId")))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid festId is required"))
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		if err := lockRoster(ctx, tx, festID); err != nil {
			return err
		}

		var rawRole string
		var targetDept *uuid.UUID
		var targetUserID *uuid.UUID
		if qErr := tx.QueryRow(ctx, `SELECT fest_role::text, department_id, user_id FROM fest_members WHERE id = $1 AND fest_id = $2`, memberID, festID).Scan(&rawRole, &targetDept, &targetUserID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Fest member not found")
			}
			return qErr
		}
		targetRole, ok := festauthz.NormalizeRole(rawRole)
		if !ok {
			return httputil.Forbidden("Cannot remove unknown role")
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !festauthz.CanAppointRole(subj, targetRole, festauthz.Target{FestID: festID, DepartmentID: targetDept}) {
			return httputil.Forbidden("Insufficient permission to remove this role in the target scope")
		}
		// Prevent removing the last active senior SRC (SRC_2YR).
		if targetRole == festauthz.RoleSRC2YR {
			var remaining int64
			if qErr := tx.QueryRow(ctx, `
				SELECT COUNT(*) FROM fest_members
				WHERE fest_id = $1 AND fest_role = 'SRC_2YR' AND active = true AND user_id IS NOT NULL AND id <> $2
			`, festID, memberID).Scan(&remaining); qErr != nil {
				return qErr
			}
			if remaining == 0 {
				return httputil.Conflict("LAST_SRC", "Cannot remove the final SRC_2YR")
			}
		}
		if dErr := q.DeactivateFestMember(ctx, sqlc.DeactivateFestMemberParams{ID: memberID, FestID: festID}); dErr != nil {
			return dErr
		}
		// Revoke all event-level check-in/swag access if the user has no other active fest roles.
		if targetUserID != nil {
			var otherActive bool
			if oErr := tx.QueryRow(ctx, `
				SELECT EXISTS (
					SELECT 1 FROM public.fest_members
					WHERE fest_id = $1 AND user_id = $2 AND active = true AND id <> $3
				)
			`, festID, *targetUserID, memberID).Scan(&otherActive); oErr != nil {
				return oErr
			}
			if !otherActive {
				if _, rErr := tx.Exec(ctx, `
					UPDATE public.event_staff es
					SET active = false, updated_at = now()
					FROM public.events e
					WHERE es.event_id = e.id AND e.fest_id = $1 AND es.user_id = $2 AND es.active = true
				`, festID, *targetUserID); rErr != nil {
					return rErr
				}
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) listDepartments(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	festID, err := uuid.Parse(strings.TrimSpace(r.URL.Query().Get("festId")))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid festId is required"))
		return
	}
	ctx := r.Context()
	var rows []sqlc.Department
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		var isMember bool
		if mErr := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM fest_members
				WHERE fest_id = $1 AND user_id = $2 AND active = true
			)
		`, festID, uid).Scan(&isMember); mErr != nil {
			return mErr
		}
		if !isMember {
			return httputil.Forbidden("Active fest staff role required")
		}
		var lErr error
		rows, lErr = q.ListFestDepartments(ctx, festID)
		return lErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"departments": rows})
}

func (h *Handler) createDepartment(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		FestID string `json:"festId"`
		Name   string `json:"name"`
		Slug   string `json:"slug"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	festID, pErr := uuid.Parse(body.FestID)
	if pErr != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid festId is required"))
		return
	}
	ctx := r.Context()
	var dept sqlc.Department
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, q *sqlc.Queries) error {
		if rErr := h.requireSRC(ctx, tx, q, uid, festID); rErr != nil {
			return rErr
		}
		var cErr error
		dept, cErr = q.CreateFestDepartment(ctx, sqlc.CreateFestDepartmentParams{
			FestID: festID,
			Name:   strings.TrimSpace(body.Name),
			Slug:   strings.ToLower(strings.TrimSpace(body.Slug)),
		})
		return cErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, dept)
}

func canAccessStaffEvent(isSRC bool, allowedDepts map[uuid.UUID]bool, assignedEvents map[uuid.UUID]bool, ev sqlc.ListFestEventsRow) bool {
	if isSRC {
		return true
	}
	if ev.DepartmentID.Valid && allowedDepts[ev.DepartmentID.Bytes] {
		return true
	}
	return assignedEvents[ev.ID]
}

func (h *Handler) listStaffEvents(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	festID, err := uuid.Parse(strings.TrimSpace(r.URL.Query().Get("festId")))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid festId is required"))
		return
	}
	ctx := r.Context()
	var out []sqlc.ListFestEventsRow
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		isSRC, sErr := middleware.IsFestSRC(ctx, tx, uid, festID)
		if sErr != nil {
			return sErr
		}
		allowedDepts := make(map[uuid.UUID]bool, 4)
		assignedEvents := make(map[uuid.UUID]bool, 8)
		if !isSRC {
			dRows, dErr := tx.Query(ctx, `
				SELECT department_id FROM fest_members
				WHERE fest_id = $1 AND user_id = $2 AND active = true AND fest_role IN ('HEAD', 'SUBHEAD') AND department_id IS NOT NULL
			`, festID, uid)
			if dErr != nil {
				return dErr
			}
			defer dRows.Close()
			for dRows.Next() {
				var dID uuid.UUID
				if scanErr := dRows.Scan(&dID); scanErr != nil {
					return scanErr
				}
				allowedDepts[dID] = true
			}
			if dRows.Err() != nil {
				return dRows.Err()
			}

			eRows, eErr := tx.Query(ctx, `
				SELECT es.event_id
				FROM event_staff es
				JOIN events e ON e.id = es.event_id
				WHERE e.fest_id = $1 AND e.deleted_at IS NULL
				  AND es.user_id = $2 AND es.active = true AND (es.expires_at IS NULL OR es.expires_at > now()) AND es.can_checkin = true
			`, festID, uid)
			if eErr != nil {
				return eErr
			}
			defer eRows.Close()
			for eRows.Next() {
				var evID uuid.UUID
				if scanErr := eRows.Scan(&evID); scanErr != nil {
					return scanErr
				}
				assignedEvents[evID] = true
			}
			if eRows.Err() != nil {
				return eRows.Err()
			}
		}

		rows, lErr := q.ListFestEvents(ctx, pgtype.UUID{Bytes: festID, Valid: true})
		if lErr != nil {
			return lErr
		}
		out = make([]sqlc.ListFestEventsRow, 0, len(rows))
		for _, ev := range rows {
			if canAccessStaffEvent(isSRC, allowedDepts, assignedEvents, ev) {
				out = append(out, ev)
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"events": out})
}

func (h *Handler) listEventStaff(w http.ResponseWriter, r *http.Request) {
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

	type staffRow struct {
		ID             uuid.UUID  `json:"id"`
		UserID         uuid.UUID  `json:"userId"`
		FullName       string     `json:"fullName"`
		Email          string     `json:"email"`
		FestRole       string     `json:"festRole"`
		DepartmentName *string    `json:"departmentName"`
		CanCheckin     bool       `json:"canCheckin"`
		Active         bool       `json:"active"`
		CanSwag        bool       `json:"canSwag"`
		ExpiresAt      *time.Time `json:"expiresAt"`
		UpdatedAt      time.Time  `json:"updatedAt"`
	}
	type eligibleMember struct {
		UserID         uuid.UUID `json:"userId"`
		FullName       string    `json:"fullName"`
		Email          string    `json:"email"`
		FestRole       string    `json:"festRole"`
		DepartmentName *string   `json:"departmentName"`
	}

	ctx := r.Context()
	staff := make([]staffRow, 0, 16)
	eligible := make([]eligibleMember, 0, 32)
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		allowed, permErr := middleware.CanAssignEventStaff(ctx, tx, actorID, eventID)
		if permErr != nil {
			return permErr
		}
		if !allowed {
			return httputil.Forbidden("SRC, HEAD, or SUBHEAD permission required")
		}

		var festID pgtype.UUID
		if qErr := tx.QueryRow(ctx, `SELECT fest_id FROM events WHERE id = $1 AND deleted_at IS NULL`, eventID).Scan(&festID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Event not found")
			}
			return qErr
		}

		rows, qErr := tx.Query(ctx, `
			SELECT es.id, es.user_id, u.full_name, u.email,
			       COALESCE((SELECT fm.fest_role::text FROM fest_members fm WHERE fm.fest_id = e.fest_id AND fm.user_id = es.user_id AND fm.active = true LIMIT 1), 'VOLUNTEER'),
			       (SELECT d.name FROM fest_members fm JOIN departments d ON d.id = fm.department_id WHERE fm.fest_id = e.fest_id AND fm.user_id = es.user_id AND fm.active = true LIMIT 1),
			       es.can_checkin, es.active AND (es.expires_at IS NULL OR es.expires_at > now()), es.can_swag, es.expires_at, es.updated_at
			FROM event_staff es
			JOIN events e ON e.id = es.event_id
			JOIN users u ON u.id = es.user_id
			WHERE es.event_id = $1
			ORDER BY es.active DESC, u.full_name ASC
		`, eventID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var item staffRow
			if sErr := rows.Scan(&item.ID, &item.UserID, &item.FullName, &item.Email, &item.FestRole, &item.DepartmentName, &item.CanCheckin, &item.Active, &item.CanSwag, &item.ExpiresAt, &item.UpdatedAt); sErr != nil {
				return sErr
			}
			staff = append(staff, item)
		}
		if rows.Err() != nil {
			return rows.Err()
		}

		if festID.Valid {
			mRows, mErr := tx.Query(ctx, `
				SELECT DISTINCT ON (fm.user_id) fm.user_id, COALESCE(u.full_name, fm.email), fm.email, fm.fest_role::text, d.name
				FROM fest_members fm
				JOIN users u ON u.id = fm.user_id AND u.deleted_at IS NULL
				LEFT JOIN departments d ON d.id = fm.department_id
				WHERE fm.fest_id = $1 AND fm.active = true AND fm.user_id IS NOT NULL
				ORDER BY fm.user_id, fm.created_at ASC
			`, uuid.UUID(festID.Bytes))
			if mErr != nil {
				return mErr
			}
			defer mRows.Close()
			for mRows.Next() {
				var m eligibleMember
				if sErr := mRows.Scan(&m.UserID, &m.FullName, &m.Email, &m.FestRole, &m.DepartmentName); sErr != nil {
					return sErr
				}
				eligible = append(eligible, m)
			}
			if mRows.Err() != nil {
				return mRows.Err()
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"staff": staff, "eligibleMembers": eligible})
}

func canModifyTargetStaff(ctx context.Context, tx pgx.Tx, festID, actorID, targetUserID uuid.UUID) error {
	var actorIsHigher bool
	if err := tx.QueryRow(ctx, `
		SELECT (
			EXISTS (SELECT 1 FROM users WHERE id = $1 AND global_role = 'PLATFORM_ADMIN' AND deleted_at IS NULL)
			OR EXISTS (SELECT 1 FROM fest_members WHERE fest_id = $2 AND user_id = $1 AND fest_role IN ('SRC','SRC_1YR','SRC_2YR','HEAD') AND active = true)
		)
	`, actorID, festID).Scan(&actorIsHigher); err != nil {
		return err
	}
	if actorIsHigher {
		return nil
	}
	var targetHigher bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM fest_members WHERE fest_id = $1 AND user_id = $2 AND fest_role IN ('SRC','SRC_1YR','SRC_2YR','HEAD') AND active = true)
	`, festID, targetUserID).Scan(&targetHigher); err != nil {
		return err
	}
	if targetHigher {
		return httputil.Forbidden("SUBHEAD cannot modify SRC or HEAD permissions")
	}
	return nil
}

func (h *Handler) assignEventStaff(w http.ResponseWriter, r *http.Request) {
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
		UserID     string     `json:"userId"`
		CanCheckin bool       `json:"canCheckin"`
		CanSwag    *bool      `json:"canSwag"`
		ExpiresAt  *time.Time `json:"expiresAt"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	if body.ExpiresAt != nil && !body.ExpiresAt.After(time.Now()) {
		httputil.HandleError(w, httputil.BadRequest("Expiry must be in the future"))
		return
	}
	targetUserID, pErr := uuid.Parse(strings.TrimSpace(body.UserID))
	if pErr != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid userId is required"))
		return
	}

	ctx := r.Context()
	var assignment map[string]any
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		allowed, permErr := middleware.CanAssignEventStaff(ctx, tx, actorID, eventID)
		if permErr != nil {
			return permErr
		}
		if !allowed {
			return httputil.Forbidden("SRC, HEAD, or SUBHEAD permission required to assign event staff")
		}

		var festID pgtype.UUID
		if qErr := tx.QueryRow(ctx, `SELECT fest_id FROM events WHERE id = $1 AND deleted_at IS NULL`, eventID).Scan(&festID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Event not found")
			}
			return qErr
		}
		if !festID.Valid {
			return httputil.Conflict("NOT_FEST_EVENT", "Event does not belong to a fest")
		}

		var isFestMember bool
		if qErr := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM fest_members
				WHERE fest_id = $1 AND user_id = $2 AND active = true
			)
		`, uuid.UUID(festID.Bytes), targetUserID).Scan(&isFestMember); qErr != nil {
			return qErr
		}
		if !isFestMember {
			return httputil.Conflict("NOT_FEST_MEMBER", "Target user is not an active member of this fest")
		}
		if hErr := canModifyTargetStaff(ctx, tx, festID.Bytes, actorID, targetUserID); hErr != nil {
			return hErr
		}

		var rowID uuid.UUID
		var canCheckin, active bool
		if qErr := tx.QueryRow(ctx, `
			SELECT * FROM public.tekron_set_gate_access($1,$2,$3,$4,$5)
        `, eventID, targetUserID, body.CanCheckin, body.CanSwag, body.ExpiresAt).Scan(&rowID, &canCheckin, &active); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.Forbidden("Assignment outside your scope")
			}
			return qErr
		}
		assignment = map[string]any{
			"id":         rowID,
			"eventId":    eventID,
			"userId":     targetUserID,
			"canCheckin": canCheckin,
			"active":     active,
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, assignment)
}

func (h *Handler) revokeEventStaff(w http.ResponseWriter, r *http.Request) {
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
	targetUserID, err := httputil.ParseUUIDParam(r, "userId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, actorID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		allowed, permErr := middleware.CanAssignEventStaff(ctx, tx, actorID, eventID)
		if permErr != nil {
			return permErr
		}
		if !allowed {
			return httputil.Forbidden("SRC, HEAD, or SUBHEAD permission required to revoke event staff")
		}
		var festID pgtype.UUID
		if qErr := tx.QueryRow(ctx, `SELECT fest_id FROM events WHERE id = $1 AND deleted_at IS NULL`, eventID).Scan(&festID); qErr != nil {
			return qErr
		}
		if festID.Valid {
			if hErr := canModifyTargetStaff(ctx, tx, festID.Bytes, actorID, targetUserID); hErr != nil {
				return hErr
			}
		}
		var revoked bool
		if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM public.tekron_assign_gate($1,$2,NULL))", eventID, targetUserID).Scan(&revoked); err != nil {
			return err
		}
		if !revoked {
			return httputil.NotFound("Event staff assignment not found")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"revoked": true, "eventId": eventID, "userId": targetUserID})
}

//nolint:unused // unmounted Tekron event helper kept for follow-up cleanup
func (h *Handler) publishEvent(w http.ResponseWriter, r *http.Request) {
	h.transitionEventVisibility(w, r, "PUBLISHED")
}

//nolint:unused // unmounted Tekron event helper kept for follow-up cleanup
func (h *Handler) unpublishEvent(w http.ResponseWriter, r *http.Request) {
	h.transitionEventVisibility(w, r, "HIDDEN")
}

//nolint:unused // unmounted Tekron event helper kept for follow-up cleanup
func (h *Handler) endEvent(w http.ResponseWriter, r *http.Request) {
	h.transitionEventVisibility(w, r, "ENDED")
}

//nolint:unused // unmounted Tekron event helper kept for follow-up cleanup
func (h *Handler) cancelEvent(w http.ResponseWriter, r *http.Request) {
	h.transitionEventVisibility(w, r, "CANCELLED")
}

//nolint:unused // unmounted Tekron event helper kept for follow-up cleanup
func (h *Handler) transitionEventVisibility(w http.ResponseWriter, r *http.Request, target string) {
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
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		if !h.canManageFestEvent(ctx, tx, q, uid, eventID) {
			return httputil.Forbidden("Insufficient permissions for event")
		}
		var curVis, title, regType string
		var slug pgtype.Text
		var festID, deptID pgtype.UUID
		var startTime, endTime time.Time
		var regStart, regEnd pgtype.Timestamptz
		var regCount int32
		var isPaid bool
		var pricePaise int64
		var teamMin, teamMax, maxCap, maxPart pgtype.Int4
		if qErr := tx.QueryRow(ctx, `
			SELECT COALESCE(fest_visibility::text, 'HIDDEN'), title, slug, fest_id, department_id,
			       start_time, end_time, registration_start_time, registration_end_time,
			       registration_count, is_paid, price_paise, registration_type::text,
			       team_min, team_max, max_capacity, max_participants
			FROM events WHERE id = $1 AND deleted_at IS NULL FOR UPDATE
		`, eventID).Scan(&curVis, &title, &slug, &festID, &deptID, &startTime, &endTime, &regStart, &regEnd, &regCount, &isPaid, &pricePaise, &regType, &teamMin, &teamMax, &maxCap, &maxPart); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Event not found")
			}
			return qErr
		}
		if curVis == "CANCELLED" && target == "PUBLISHED" {
			return httputil.Conflict("INVALID_TRANSITION", "Cannot publish a cancelled event")
		}
		if target == "PUBLISHED" {
			if strings.TrimSpace(title) == "" || !slug.Valid || strings.TrimSpace(slug.String) == "" {
				return httputil.BadRequest("Event title and slug are required before publishing")
			}
			if !endTime.After(startTime) {
				return httputil.BadRequest("Event endTime must be after startTime before publishing")
			}
			if regStart.Valid && regEnd.Valid && !regEnd.Time.After(regStart.Time) {
				return httputil.BadRequest("Registration end time must be after start time")
			}
			if isPaid && pricePaise <= 0 {
				return httputil.BadRequest("Paid event must have a positive price before publishing")
			}
			if maxCap.Valid && maxCap.Int32 < 1 || (maxPart.Valid && maxPart.Int32 < 1) {
				return httputil.BadRequest("Capacity limits must be at least 1")
			}
			if regType == "TEAM" && teamMin.Valid && teamMax.Valid && teamMax.Int32 < teamMin.Int32 {
				return httputil.BadRequest("teamMax must be >= teamMin")
			}
			if festID.Valid && deptID.Valid {
				var okDept bool
				if queryErr := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM departments WHERE id = $1 AND fest_id = $2)`, uuid.UUID(deptID.Bytes), uuid.UUID(festID.Bytes)).Scan(&okDept); queryErr != nil {
					return queryErr
				}
				if !okDept {
					return httputil.BadRequest("Event department does not belong to fest")
				}
			}
		}
		if target == "HIDDEN" && regCount > 0 {
			return httputil.Conflict("HAS_REGISTRATIONS", "Cannot unpublish an event with existing registrations; cancel it instead")
		}
		if _, uErr := tx.Exec(ctx, `
			UPDATE events SET fest_visibility = $2::"TekronEventVisibility", updated_at = NOW() WHERE id = $1
		`, eventID, target); uErr != nil {
			return uErr
		}
		if err := writeAuditLog(ctx, tx, uid, eventID, "EVENT_"+target, map[string]any{"visibility": curVis}, map[string]any{"visibility": target}, r.RemoteAddr); err != nil {
			return err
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"eventId": eventID, "visibility": target})
}
