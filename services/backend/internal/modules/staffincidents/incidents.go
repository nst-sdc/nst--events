// Package staffincidents implements shared Tekron 3.0 operational incident
// reporting, escalation, and resolution across SRC_2YR, SRC_1YR, HEAD, SUBHEAD,
// and VOLUNTEER workspaces. Distinct from participant support_tickets.
package staffincidents

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

// Incident status constants.
const (
	StatusOpen         = "OPEN"
	StatusAcknowledged = "ACKNOWLEDGED"
	StatusInProgress   = "IN_PROGRESS"
	StatusResolved     = "RESOLVED"
	StatusClosed       = "CLOSED"

	SevLow      = "LOW"
	SevMedium   = "MEDIUM"
	SevHigh     = "HIGH"
	SevCritical = "CRITICAL"
)

var (
	validCategories = map[string]bool{
		"SAFETY": true, "VENUE": true, "EQUIPMENT": true, "STAFFING": true,
		"CROWD": true, "SCHEDULE": true, "TECHNICAL": true, "OTHER": true,
	}
	errForbidden = errors.New("FORBIDDEN")
	errConflict  = errors.New("VERSION_CONFLICT")
	errBadInput  = errors.New("INVALID_INPUT")
)

// Handler serves /v1/staff/incidents*.
type Handler struct {
	pool *database.AppPool
}

// NewHandler constructs a staffincidents Handler.
func NewHandler(pool *database.AppPool) *Handler {
	return &Handler{pool: pool}
}

// MountRoutes mounts shared incident endpoints under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	r.Route("/staff/incidents", func(ir chi.Router) {
		ir.Use(authn)
		ir.Get("/overview", h.getOverview)
		ir.Get("/", h.listIncidents)
		ir.Post("/", h.createIncident)
		ir.Get("/{id}", h.getIncident)
		ir.Patch("/{id}", h.updateIncident)
		ir.Post("/{id}/assign", h.assignIncident)
		ir.Get("/{id}/activity", h.listActivity)
	})
}

func validStatus(s string) bool {
	return s == StatusOpen || s == StatusAcknowledged || s == StatusInProgress || s == StatusResolved || s == StatusClosed
}

func validSeverity(s string) bool {
	return s == SevLow || s == SevMedium || s == SevHigh || s == SevCritical
}

func primaryRoleForFest(subj festauthz.Subject, festID uuid.UUID) (festauthz.Role, bool) {
	var best festauthz.Role
	for _, m := range subj.Memberships {
		if m.FestID != festID {
			continue
		}
		if festauthz.RoleRank(m.Role) > festauthz.RoleRank(best) {
			best = m.Role
		}
	}
	return best, best != ""
}

func hasActiveEventAssignment(subj festauthz.Subject, eventID uuid.UUID) bool {
	for _, a := range subj.Assignments {
		if a.EventID == eventID {
			return true
		}
	}
	return false
}

func canManageIncident(subj festauthz.Subject, festID, deptID uuid.UUID, eventID *uuid.UUID) bool {
	for _, m := range subj.Memberships {
		if m.FestID != festID {
			continue
		}
		switch m.Role {
		case festauthz.RoleSRC2YR, festauthz.RoleSRC1YR:
			return true
		case festauthz.RoleHEAD:
			if m.DepartmentID != nil && *m.DepartmentID == deptID {
				return true
			}
		case festauthz.RoleSUBHEAD:
			if m.DepartmentID != nil && *m.DepartmentID == deptID {
				return true
			}
			if eventID != nil && hasActiveEventAssignment(subj, *eventID) {
				return true
			}
		}
	}
	return false
}

func canReportIncident(subj festauthz.Subject, festID, deptID uuid.UUID, eventID *uuid.UUID) bool {
	if canManageIncident(subj, festID, deptID, eventID) {
		return true
	}
	if eventID == nil {
		return false
	}
	for _, m := range subj.Memberships {
		if m.FestID == festID && m.Role == festauthz.RoleVOLUNTEER && hasActiveEventAssignment(subj, *eventID) {
			return true
		}
	}
	return false
}

func resolveFestID(ctx context.Context, tx pgx.Tx, slug string) (uuid.UUID, error) {
	slug = strings.TrimSpace(slug)
	if slug == "" {
		slug = "tekron"
	}
	var id uuid.UUID
	err := tx.QueryRow(ctx, `SELECT id FROM fests WHERE slug = $1`, slug).Scan(&id)
	return id, err
}

func recordActivity(ctx context.Context, tx pgx.Tx, incidentID, actorID uuid.UUID, actorRole, action string, prev, next any, note *string) error {
	var prevJSON, nextJSON *string
	if prev != nil {
		b, _ := json.Marshal(prev)
		s := string(b)
		prevJSON = &s
	}
	if next != nil {
		b, _ := json.Marshal(next)
		s := string(b)
		nextJSON = &s
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO staff_incident_activity (incident_id, actor_id, actor_role, action, previous_value, new_value, note)
		VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
	`, incidentID, actorID, actorRole, action, prevJSON, nextJSON, note)
	return err
}

// Queue all recipients in a single statement. The caller persists the marker
// in the same transaction, so a failed insert or version conflict rolls back the batch.
func enqueueCriticalJobs(ctx context.Context, tx pgx.Tx, festID, incidentID uuid.UUID, title, category string, location *string, eventID *uuid.UUID) (int, error) {
	tag, err := tx.Exec(ctx, `INSERT INTO jobs(kind,payload,run_at)
      SELECT 'email.send',jsonb_strip_nulls(jsonb_build_object(
          'category','INCIDENT_CRITICAL','incidentId',$2::uuid,'recipientId',s.user_id,
          'title',$3::text,'incidentType',$4::text,'idempotencyKey','INCIDENT_CRITICAL:'||$2::uuid::text||':'||s.user_id::text,
          'location',nullif(trim($5::text),''),'eventId',$6::uuid)),now()
      FROM (SELECT DISTINCT user_id FROM public.tekron_fest_src_user_ids($1)) s`, festID, incidentID, title, category, location, eventID)
	if err != nil {
		return 0, fmt.Errorf("queue incident alerts: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

func (h *Handler) requireUser(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.WriteProblem(w, http.StatusUnauthorized, "UNAUTHENTICATED", "Sign in required")
		return uuid.Nil, false
	}
	return uid, true
}

type incidentDTO struct {
	ID              string     `json:"id"`
	FestID          string     `json:"festId"`
	DepartmentID    string     `json:"departmentId"`
	DepartmentName  string     `json:"departmentName"`
	EventID         *string    `json:"eventId"`
	EventTitle      *string    `json:"eventTitle"`
	ReportedBy      string     `json:"reportedBy"`
	ReporterName    string     `json:"reporterName"`
	AssignedTo      *string    `json:"assignedTo"`
	AssigneeName    *string    `json:"assigneeName"`
	Title           string     `json:"title"`
	Description     string     `json:"description"`
	Category        string     `json:"category"`
	Severity        string     `json:"severity"`
	Status          string     `json:"status"`
	Location        *string    `json:"location"`
	ResolutionNotes *string    `json:"resolutionNotes"`
	ResolvedAt      *time.Time `json:"resolvedAt"`
	EscalatedToRole *string    `json:"escalatedToRole"`
	EscalatedAt     *time.Time `json:"escalatedAt"`
	CriticalAlerted bool       `json:"criticalAlerted"`
	Version         int        `json:"version"`
	CreatedAt       time.Time  `json:"createdAt"`
	UpdatedAt       time.Time  `json:"updatedAt"`
}

func (h *Handler) getOverview(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	festSlug := r.URL.Query().Get("festSlug")
	var out struct {
		FestID        string `json:"festId"`
		Role          string `json:"role"`
		CanManage     bool   `json:"canManage"`
		Total         int    `json:"total"`
		Open          int    `json:"open"`
		Acknowledged  int    `json:"acknowledged"`
		InProgress    int    `json:"inProgress"`
		Resolved      int    `json:"resolved"`
		Closed        int    `json:"closed"`
		HighCount     int    `json:"highCount"`
		CriticalCount int    `json:"criticalCount"`
		MyReports     int    `json:"myReports"`
	}

	err := database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		festID, err := resolveFestID(r.Context(), tx, festSlug)
		if err != nil {
			return err
		}
		subj, err := festauthz.LoadSubject(r.Context(), tx, userID)
		if err != nil {
			return err
		}
		role, member := primaryRoleForFest(subj, festID)
		if !member {
			return errForbidden
		}
		out.FestID = festID.String()
		out.Role = string(role)
		out.CanManage = role == festauthz.RoleSRC2YR || role == festauthz.RoleSRC1YR || role == festauthz.RoleHEAD || role == festauthz.RoleSUBHEAD

		return tx.QueryRow(r.Context(), `
			SELECT
				COUNT(*)::int,
				COUNT(*) FILTER (WHERE status = 'OPEN')::int,
				COUNT(*) FILTER (WHERE status = 'ACKNOWLEDGED')::int,
				COUNT(*) FILTER (WHERE status = 'IN_PROGRESS')::int,
				COUNT(*) FILTER (WHERE status = 'RESOLVED')::int,
				COUNT(*) FILTER (WHERE status = 'CLOSED')::int,
				COUNT(*) FILTER (WHERE severity = 'HIGH' AND status NOT IN ('RESOLVED','CLOSED'))::int,
				COUNT(*) FILTER (WHERE severity = 'CRITICAL' AND status NOT IN ('RESOLVED','CLOSED'))::int,
				COUNT(*) FILTER (WHERE reported_by = $2)::int
			FROM staff_incidents
			WHERE fest_id = $1
		`, festID, userID).Scan(
			&out.Total, &out.Open, &out.Acknowledged, &out.InProgress, &out.Resolved, &out.Closed,
			&out.HighCount, &out.CriticalCount, &out.MyReports,
		)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "FEST_NOT_FOUND", "Fest not found")
		return
	}
	if errors.Is(err, errForbidden) {
		httputil.WriteProblem(w, http.StatusForbidden, "FORBIDDEN", "Staff access required")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "INCIDENT_OVERVIEW_FAILED", "Failed to load incident overview")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) listIncidents(w http.ResponseWriter, r *http.Request) {
	params := r.URL.Query()
	offset, _ := strconv.Atoi(params.Get("offset"))
	if offset < 0 || offset > 1000000 || len(params.Get("q")) > 120 {
		httputil.HandleError(w, httputil.BadRequest("Invalid staff list filter"))
		return
	}
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	festSlug := q.Get("festSlug")
	scope := strings.ToLower(strings.TrimSpace(q.Get("scope")))
	statusF := strings.ToUpper(strings.TrimSpace(q.Get("status")))
	sevF := strings.ToUpper(strings.TrimSpace(q.Get("severity")))
	catF := strings.ToUpper(strings.TrimSpace(q.Get("category")))
	deptF := strings.TrimSpace(q.Get("departmentId"))
	eventF := strings.TrimSpace(q.Get("eventId"))

	var items []incidentDTO
	err := database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		festID, err := resolveFestID(r.Context(), tx, festSlug)
		if err != nil {
			return err
		}
		subj, err := festauthz.LoadSubject(r.Context(), tx, userID)
		if err != nil {
			return err
		}
		if _, member := primaryRoleForFest(subj, festID); !member {
			return errForbidden
		}

		where := []string{"i.fest_id = $1"}
		args := []any{festID}
		add := func(expr string, val any) {
			args = append(args, val)
			where = append(where, fmt.Sprintf(expr, len(args)))
		}
		if q := params.Get("q"); q != "" {
			add("strpos(lower(i.title),lower($%d))>0", q)
		}
		if record := params.Get("record"); record != "" {
			add("i.id::text=$%d", record)
		}
		if scope == "mine" {
			add("i.reported_by = $%d", userID)
		}
		if statusF != "" && validStatus(statusF) {
			add("i.status = $%d", statusF)
		}
		if sevF != "" && validSeverity(sevF) {
			add("i.severity = $%d", sevF)
		}
		if catF != "" && validCategories[catF] {
			add("i.category = $%d", catF)
		}
		if deptF != "" {
			if id, perr := uuid.Parse(deptF); perr == nil {
				add("i.department_id = $%d", id)
			}
		}
		if eventF != "" {
			if id, perr := uuid.Parse(eventF); perr == nil {
				add("i.event_id = $%d", id)
			}
		}

		rows, err := tx.Query(r.Context(), `
			SELECT i.id, i.fest_id, i.department_id, COALESCE(d.name,''),
			       i.event_id, e.title,
			       i.reported_by, COALESCE(ru.full_name, ru.email,''),
			       i.assigned_to, au.full_name,
			       i.title, i.description, i.category, i.severity, i.status,
			       i.location, i.resolution_notes, i.resolved_at,
			       i.escalated_to_role, i.escalated_at, (i.critical_notified_at IS NOT NULL),
			       i.version, i.created_at, i.updated_at
			FROM staff_incidents i
			LEFT JOIN departments d ON d.id = i.department_id
			LEFT JOIN events e ON e.id = i.event_id
			LEFT JOIN users ru ON ru.id = i.reported_by
			LEFT JOIN users au ON au.id = i.assigned_to
			WHERE `+strings.Join(where, " AND ")+`
			ORDER BY CASE i.severity WHEN 'CRITICAL' THEN 4 WHEN 'HIGH' THEN 3 WHEN 'MEDIUM' THEN 2 ELSE 1 END DESC, i.created_at DESC,i.id LIMIT 200 OFFSET `+strconv.Itoa(offset)+`
		`, args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		items = make([]incidentDTO, 0)
		for rows.Next() {
			it, sErr := scanIncident(rows)
			if sErr != nil {
				return sErr
			}
			items = append(items, it)
		}
		return rows.Err()
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "FEST_NOT_FOUND", "Fest not found")
		return
	}
	if errors.Is(err, errForbidden) {
		httputil.WriteProblem(w, http.StatusForbidden, "FORBIDDEN", "Staff access required")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "INCIDENT_LIST_FAILED", "Failed to list incidents")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"incidents": items})
}

func scanIncident(row pgx.Row) (incidentDTO, error) {
	var it incidentDTO
	var id, fid, did, rby uuid.UUID
	var eid, aid *uuid.UUID
	err := row.Scan(
		&id, &fid, &did, &it.DepartmentName,
		&eid, &it.EventTitle,
		&rby, &it.ReporterName,
		&aid, &it.AssigneeName,
		&it.Title, &it.Description, &it.Category, &it.Severity, &it.Status,
		&it.Location, &it.ResolutionNotes, &it.ResolvedAt,
		&it.EscalatedToRole, &it.EscalatedAt, &it.CriticalAlerted,
		&it.Version, &it.CreatedAt, &it.UpdatedAt,
	)
	if err != nil {
		return it, err
	}
	it.ID = id.String()
	it.FestID = fid.String()
	it.DepartmentID = did.String()
	it.ReportedBy = rby.String()
	if eid != nil {
		s := eid.String()
		it.EventID = &s
	}
	if aid != nil {
		s := aid.String()
		it.AssignedTo = &s
	}
	return it, nil
}

func (h *Handler) createIncident(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req struct {
		FestSlug     string  `json:"festSlug"`
		Title        string  `json:"title"`
		Description  string  `json:"description"`
		Category     string  `json:"category"`
		Severity     string  `json:"severity"`
		DepartmentID string  `json:"departmentId"`
		EventID      *string `json:"eventId"`
		Location     *string `json:"location"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}
	req.Title = strings.TrimSpace(req.Title)
	cat := strings.ToUpper(strings.TrimSpace(req.Category))
	sev := strings.ToUpper(strings.TrimSpace(req.Severity))
	if len(req.Title) < 3 || len(req.Title) > 160 || !validCategories[cat] || !validSeverity(sev) {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_INCIDENT", "Valid title, category, and severity are required")
		return
	}
	deptID, err := uuid.Parse(strings.TrimSpace(req.DepartmentID))
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_DEPT", "Valid departmentId UUID required")
		return
	}
	var eventID *uuid.UUID
	if req.EventID != nil && strings.TrimSpace(*req.EventID) != "" {
		parsed, perr := uuid.Parse(strings.TrimSpace(*req.EventID))
		if perr != nil {
			httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_EVENT", "Invalid eventId UUID")
			return
		}
		eventID = &parsed
	}

	var resp struct {
		ID              string  `json:"id"`
		Status          string  `json:"status"`
		EscalatedToRole *string `json:"escalatedToRole"`
		CriticalAlerted int     `json:"criticalNotificationsQueued"`
		NotifyWarnings  int     `json:"notifyWarnings"`
		Version         int     `json:"version"`
	}

	err = database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		festID, err := resolveFestID(r.Context(), tx, req.FestSlug)
		if err != nil {
			return err
		}
		subj, err := festauthz.LoadSubject(r.Context(), tx, userID)
		if err != nil {
			return err
		}
		actorRole, member := primaryRoleForFest(subj, festID)
		if !member || !canReportIncident(subj, festID, deptID, eventID) {
			return errForbidden
		}
		var deptOK bool
		if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM departments WHERE id = $1 AND fest_id = $2)`, deptID, festID).Scan(&deptOK); err != nil || !deptOK {
			return errBadInput
		}
		if eventID != nil {
			var evOK bool
			if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM events WHERE id = $1 AND fest_id = $2)`, *eventID, festID).Scan(&evOK); err != nil || !evOK {
				return errBadInput
			}
		}

		var escRole *string
		var escAt *time.Time
		now := time.Now().UTC()
		switch sev {
		case SevHigh:
			rStr := "SUPERVISOR"
			escRole = &rStr
			escAt = &now
		case SevCritical:
			rStr := "SRC"
			escRole = &rStr
			escAt = &now
		}

		incidentID := uuid.New()
		var key *string
		if sev == SevCritical {
			count, err := enqueueCriticalJobs(r.Context(), tx, festID, incidentID, req.Title, cat, req.Location, eventID)
			if err != nil {
				return err
			}
			resp.CriticalAlerted = count
			if count > 0 {
				k := "INCIDENT_CRITICAL:" + incidentID.String()
				key = &k
			} else {
				resp.NotifyWarnings = 1
			}
		}
		var ver int
		if err := tx.QueryRow(r.Context(), `
			INSERT INTO staff_incidents (
				id, fest_id, department_id, event_id, reported_by, title, description,
				category, severity, location, escalated_to_role, escalated_at,critical_notification_key,critical_notified_at
			)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,CASE WHEN $13::text IS NOT NULL THEN now() END)
			RETURNING version
		`, incidentID, festID, deptID, eventID, userID, req.Title, strings.TrimSpace(req.Description), cat, sev, req.Location, escRole, escAt, key).Scan(&ver); err != nil {
			return err
		}

		if err := recordActivity(r.Context(), tx, incidentID, userID, string(actorRole), "INCIDENT_REPORTED", nil, map[string]any{
			"title": req.Title, "category": cat, "severity": sev, "status": StatusOpen,
		}, nil); err != nil {
			return err
		}
		if escRole != nil {
			note := fmt.Sprintf("Auto-escalated to %s due to %s severity", *escRole, sev)
			if err := recordActivity(r.Context(), tx, incidentID, userID, string(actorRole), "INCIDENT_ESCALATED", nil, map[string]any{
				"escalatedToRole": *escRole, "severity": sev,
			}, &note); err != nil {
				return err
			}
		}
		resp.ID = incidentID.String()
		resp.Status = StatusOpen
		resp.EscalatedToRole = escRole
		resp.Version = ver
		return nil
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "FEST_NOT_FOUND", "Fest not found")
		return
	}
	if errors.Is(err, errForbidden) {
		httputil.WriteProblem(w, http.StatusForbidden, "FORBIDDEN", "Not authorised to report this incident")
		return
	}
	if errors.Is(err, errBadInput) {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_SCOPE", "Department or event does not belong to this fest")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "INCIDENT_CREATE_FAILED", "Failed to report incident")
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, resp)
}

func (h *Handler) getIncident(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	incID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ID", "Invalid incident ID")
		return
	}
	var item incidentDTO
	err = database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		row := tx.QueryRow(r.Context(), `
			SELECT i.id, i.fest_id, i.department_id, COALESCE(d.name,''),
			       i.event_id, e.title,
			       i.reported_by, COALESCE(ru.full_name, ru.email,''),
			       i.assigned_to, au.full_name,
			       i.title, i.description, i.category, i.severity, i.status,
			       i.location, i.resolution_notes, i.resolved_at,
			       i.escalated_to_role, i.escalated_at, (i.critical_notified_at IS NOT NULL),
			       i.version, i.created_at, i.updated_at
			FROM staff_incidents i
			LEFT JOIN departments d ON d.id = i.department_id
			LEFT JOIN events e ON e.id = i.event_id
			LEFT JOIN users ru ON ru.id = i.reported_by
			LEFT JOIN users au ON au.id = i.assigned_to
			WHERE i.id = $1
		`, incID)
		var sErr error
		item, sErr = scanIncident(row)
		return sErr
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "INCIDENT_NOT_FOUND", "Incident not found")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "INCIDENT_GET_FAILED", "Failed to load incident")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"incident": item})
}

func (h *Handler) updateIncident(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	incID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ID", "Invalid incident ID")
		return
	}
	var req struct {
		Status          *string `json:"status"`
		Severity        *string `json:"severity"`
		Location        *string `json:"location"`
		ResolutionNotes *string `json:"resolutionNotes"`
		Note            *string `json:"note"`
		Version         *int    `json:"version"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}
	var newVer int
	var criticalSent, notifyWarnings int
	err = database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		var festID, deptID uuid.UUID
		var eventID *uuid.UUID
		var key *string
		var title, cat, curStatus, curSev string
		var curLoc, curRes, curEscRole *string
		var curEscAt, curResolvedAt *time.Time
		var curVer int
		if err := tx.QueryRow(r.Context(), `
			SELECT fest_id, department_id, event_id, title, category, status, severity, location, resolution_notes, escalated_to_role, escalated_at, resolved_at, version,critical_notification_key
			FROM staff_incidents WHERE id = $1
		`, incID).Scan(&festID, &deptID, &eventID, &title, &cat, &curStatus, &curSev, &curLoc, &curRes, &curEscRole, &curEscAt, &curResolvedAt, &curVer, &key); err != nil {
			return err
		}
		subj, err := festauthz.LoadSubject(r.Context(), tx, userID)
		if err != nil {
			return err
		}
		if !canManageIncident(subj, festID, deptID, eventID) {
			return errForbidden
		}
		actorRole, _ := primaryRoleForFest(subj, festID)
		if req.Version != nil && *req.Version != curVer {
			return errConflict
		}

		nextStatus := curStatus
		if req.Status != nil {
			st := strings.ToUpper(strings.TrimSpace(*req.Status))
			if !validStatus(st) {
				return errBadInput
			}
			nextStatus = st
		}
		nextSev := curSev
		if req.Severity != nil {
			sv := strings.ToUpper(strings.TrimSpace(*req.Severity))
			if !validSeverity(sv) {
				return errBadInput
			}
			nextSev = sv
		}
		nextLoc := curLoc
		if req.Location != nil {
			v := strings.TrimSpace(*req.Location)
			nextLoc = &v
		}
		nextRes := curRes
		if req.ResolutionNotes != nil {
			v := strings.TrimSpace(*req.ResolutionNotes)
			nextRes = &v
		}
		nextResolvedAt := curResolvedAt
		if (nextStatus == StatusResolved || nextStatus == StatusClosed) && nextResolvedAt == nil {
			now := time.Now().UTC()
			nextResolvedAt = &now
		}

		nextEscRole, nextEscAt := curEscRole, curEscAt
		escalated := false
		if nextSev != curSev && (nextSev == SevHigh || nextSev == SevCritical) {
			now := time.Now().UTC()
			rStr := "SUPERVISOR"
			if nextSev == SevCritical {
				rStr = "SRC"
			}
			nextEscRole = &rStr
			nextEscAt = &now
			escalated = true
		}

		if nextSev == SevCritical && key == nil {
			count, err := enqueueCriticalJobs(r.Context(), tx, festID, incID, title, cat, nextLoc, eventID)
			if err != nil {
				return err
			}
			criticalSent = count
			if count > 0 {
				k := "INCIDENT_CRITICAL:" + incID.String()
				key = &k
			} else {
				notifyWarnings = 1
			}
		}
		if err := tx.QueryRow(r.Context(), `
			UPDATE staff_incidents
			SET status = $2, severity = $3, location = $4, resolution_notes = $5,
			    resolved_at = $6, escalated_to_role = $7, escalated_at = $8,critical_notification_key=$10,critical_notified_at=CASE WHEN $10::text IS NOT NULL THEN COALESCE(critical_notified_at,now()) END,
			    version = version + 1, updated_at = NOW()
			WHERE id = $1 AND version = $9
			RETURNING version
		`, incID, nextStatus, nextSev, nextLoc, nextRes, nextResolvedAt, nextEscRole, nextEscAt, curVer, key).Scan(&newVer); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errConflict
			}
			return err
		}

		action := "INCIDENT_UPDATED"
		if nextStatus != curStatus {
			if nextStatus == StatusResolved {
				action = "INCIDENT_RESOLVED"
			} else {
				action = "INCIDENT_STATUS_CHANGED"
			}
		} else if nextSev != curSev {
			action = "INCIDENT_SEVERITY_CHANGED"
		}
		if err := recordActivity(r.Context(), tx, incID, userID, string(actorRole), action, map[string]any{
			"status": curStatus, "severity": curSev,
		}, map[string]any{
			"status": nextStatus, "severity": nextSev, "resolutionNotes": nextRes,
		}, req.Note); err != nil {
			return err
		}
		if escalated {
			note := fmt.Sprintf("Escalated to %s (%s)", *nextEscRole, nextSev)
			if err := recordActivity(r.Context(), tx, incID, userID, string(actorRole), "INCIDENT_ESCALATED", nil, map[string]any{
				"escalatedToRole": *nextEscRole, "severity": nextSev,
			}, &note); err != nil {
				return err
			}
		}
		return nil
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "INCIDENT_NOT_FOUND", "Incident not found")
		return
	}
	if errors.Is(err, errForbidden) {
		httputil.WriteProblem(w, http.StatusForbidden, "FORBIDDEN", "Not authorised to update this incident")
		return
	}
	if errors.Is(err, errConflict) {
		httputil.WriteProblem(w, http.StatusConflict, "VERSION_CONFLICT", "Incident was modified concurrently; please refresh")
		return
	}
	if errors.Is(err, errBadInput) {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_INCIDENT_UPDATE", "Invalid status or severity value")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "INCIDENT_UPDATE_FAILED", "Failed to update incident")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"id": incID.String(), "version": newVer,
		"criticalNotificationsQueued": criticalSent, "notifyWarnings": notifyWarnings,
	})
}

func (h *Handler) assignIncident(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	incID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ID", "Invalid incident ID")
		return
	}
	var req struct {
		Version    *int   `json:"version"`
		AssignedTo string `json:"assignedTo"`
		Note       string `json:"note"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}
	assigneeID, err := uuid.Parse(req.AssignedTo)
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ASSIGNEE", "Valid assignedTo UUID required")
		return
	}
	var newVer int
	err = database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		var version int
		var festID, deptID uuid.UUID
		var eventID, prevAssigned *uuid.UUID
		if err := tx.QueryRow(r.Context(), `
			SELECT fest_id, department_id, event_id, assigned_to, version FROM staff_incidents WHERE id = $1
		`, incID).Scan(&festID, &deptID, &eventID, &prevAssigned, &version); err != nil {
			return err
		}
		subj, err := festauthz.LoadSubject(r.Context(), tx, userID)
		if err != nil {
			return err
		}
		if !canManageIncident(subj, festID, deptID, eventID) {
			return errForbidden
		}
		if req.Version != nil && *req.Version != version {
			return errConflict
		}
		var targetOK bool
		if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM fest_members WHERE fest_id = $1 AND user_id = $2 AND active = true)`, festID, assigneeID).Scan(&targetOK); err != nil || !targetOK {
			return errBadInput
		}
		if err := tx.QueryRow(r.Context(), `
			UPDATE staff_incidents SET assigned_to = $2, version = version + 1, updated_at = NOW()
			WHERE id = $1 AND version = $3 RETURNING version
		`, incID, assigneeID, version).Scan(&newVer); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errConflict
			}
			return err
		}
		actorRole, _ := primaryRoleForFest(subj, festID)
		var note *string
		if s := strings.TrimSpace(req.Note); s != "" {
			note = &s
		}
		var prev any
		if prevAssigned != nil {
			prev = map[string]any{"assignedTo": prevAssigned.String()}
		}
		return recordActivity(r.Context(), tx, incID, userID, string(actorRole), "INCIDENT_ASSIGNED", prev, map[string]any{"assignedTo": assigneeID.String()}, note)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "INCIDENT_NOT_FOUND", "Incident not found")
		return
	}
	if errors.Is(err, errConflict) {
		httputil.WriteProblem(w, http.StatusConflict, "VERSION_CONFLICT", "Incident was modified concurrently. Review the latest assignment and try again.")
		return
	}
	if errors.Is(err, errForbidden) {
		httputil.WriteProblem(w, http.StatusForbidden, "FORBIDDEN", "Not authorised to assign this incident")
		return
	}
	if errors.Is(err, errBadInput) {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ASSIGNEE", "Assignee must be an active fest member")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "INCIDENT_ASSIGN_FAILED", "Failed to assign incident")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"id": incID.String(), "version": newVer, "assignedTo": assigneeID.String()})
}

func (h *Handler) listActivity(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	incID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ID", "Invalid incident ID")
		return
	}
	type actItem struct {
		ID            string          `json:"id"`
		IncidentID    string          `json:"incidentId"`
		ActorID       string          `json:"actorId"`
		ActorName     string          `json:"actorName"`
		ActorRole     string          `json:"actorRole"`
		Action        string          `json:"action"`
		PreviousValue json.RawMessage `json:"previousValue"`
		NewValue      json.RawMessage `json:"newValue"`
		Note          *string         `json:"note"`
		CreatedAt     time.Time       `json:"createdAt"`
	}
	var items []actItem
	err = database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		rows, err := tx.Query(r.Context(), `
			SELECT a.id, a.incident_id, a.actor_id, COALESCE(u.full_name, u.email,''),
			       a.actor_role, a.action, a.previous_value, a.new_value, a.note, a.created_at
			FROM staff_incident_activity a
			LEFT JOIN users u ON u.id = a.actor_id
			WHERE a.incident_id = $1
			ORDER BY a.created_at DESC
			LIMIT 100
		`, incID)
		if err != nil {
			return err
		}
		defer rows.Close()
		items = make([]actItem, 0)
		for rows.Next() {
			var it actItem
			var id, iid, aid uuid.UUID
			if err := rows.Scan(&id, &iid, &aid, &it.ActorName, &it.ActorRole, &it.Action, &it.PreviousValue, &it.NewValue, &it.Note, &it.CreatedAt); err != nil {
				return err
			}
			it.ID = id.String()
			it.IncidentID = iid.String()
			it.ActorID = aid.String()
			items = append(items, it)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "INCIDENT_ACTIVITY_FAILED", "Failed to load incident timeline")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"activity": items})
}
