// Package stafftasks implements the shared Tekron 3.0 task management system
// used across SRC_2YR, SRC_1YR, HEAD, SUBHEAD, and VOLUNTEER workspaces.
package stafftasks

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

// Task status constants.
const (
	StatusOpen       = "OPEN"
	StatusInProgress = "IN_PROGRESS"
	StatusBlocked    = "BLOCKED"
	StatusCompleted  = "COMPLETED"
	StatusCancelled  = "CANCELLED"

	PriorityLow    = "LOW"
	PriorityNormal = "NORMAL"
	PriorityHigh   = "HIGH"
	PriorityUrgent = "URGENT"
)

// Handler serves /v1/staff/tasks*.
type Handler struct {
	pool *database.AppPool
}

// NewHandler constructs a stafftasks Handler.
func NewHandler(pool *database.AppPool) *Handler {
	return &Handler{pool: pool}
}

// MountRoutes mounts shared task endpoints under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	r.Route("/staff/tasks", func(tr chi.Router) {
		tr.Use(authn)
		tr.Get("/overview", h.getOverview)
		tr.Get("/", h.listTasks)
		tr.Post("/", h.createTask)
		tr.Get("/{id}", h.getTask)
		tr.Patch("/{id}", h.updateTask)
		tr.Post("/{id}/assign", h.reassignTask)
		tr.Post("/{id}/status", h.updateStatus)
		tr.Get("/{id}/activity", h.listActivity)
	})
}

func validPriority(p string) bool {
	return p == PriorityLow || p == PriorityNormal || p == PriorityHigh || p == PriorityUrgent
}

func validStatus(s string) bool {
	return s == StatusOpen || s == StatusInProgress || s == StatusBlocked || s == StatusCompleted || s == StatusCancelled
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

func canManageTask(subj festauthz.Subject, festID uuid.UUID, deptID *uuid.UUID) bool {
	for _, m := range subj.Memberships {
		if m.FestID != festID {
			continue
		}
		switch m.Role {
		case festauthz.RoleSRC2YR, festauthz.RoleSRC1YR:
			return true
		case festauthz.RoleHEAD:
			if m.DepartmentID != nil && deptID != nil && *m.DepartmentID == *deptID {
				return true
			}
		case festauthz.RoleSUBHEAD:
			if m.CanManageVolunteers && m.DepartmentID != nil && deptID != nil && *m.DepartmentID == *deptID {
				return true
			}
		}
	}
	return false
}

func canAssignTargetRole(subj festauthz.Subject, festID uuid.UUID, deptID *uuid.UUID, targetRole festauthz.Role) bool {
	for _, m := range subj.Memberships {
		if m.FestID != festID {
			continue
		}
		switch m.Role {
		case festauthz.RoleSRC2YR:
			return targetRole == festauthz.RoleSRC1YR || targetRole == festauthz.RoleHEAD || targetRole == festauthz.RoleSUBHEAD || targetRole == festauthz.RoleVOLUNTEER
		case festauthz.RoleSRC1YR:
			return targetRole == festauthz.RoleHEAD || targetRole == festauthz.RoleSUBHEAD || targetRole == festauthz.RoleVOLUNTEER || targetRole == festauthz.RoleSRC1YR
		case festauthz.RoleHEAD:
			if m.DepartmentID != nil && deptID != nil && *m.DepartmentID == *deptID {
				return targetRole == festauthz.RoleSUBHEAD || targetRole == festauthz.RoleVOLUNTEER
			}
		case festauthz.RoleSUBHEAD:
			if m.CanManageVolunteers && m.DepartmentID != nil && deptID != nil && *m.DepartmentID == *deptID {
				return targetRole == festauthz.RoleVOLUNTEER
			}
		}
	}
	return false
}

func recordActivity(ctx context.Context, tx pgx.Tx, taskID, actorID uuid.UUID, actorRole, action string, prev, next any, note *string) error {
	var prevJSON, nextJSON *string
	if prev != nil {
		b, err := json.Marshal(prev)
		if err != nil {
			return err
		}
		s := string(b)
		prevJSON = &s
	}
	if next != nil {
		b, err := json.Marshal(next)
		if err != nil {
			return err
		}
		s := string(b)
		nextJSON = &s
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO staff_task_activity (task_id, actor_id, actor_role, action, previous_value, new_value, note)
		VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
	`, taskID, actorID, actorRole, action, prevJSON, nextJSON, note)
	return err
}

func (h *Handler) resolveTargetMember(ctx context.Context, tx pgx.Tx, festID, targetUserID uuid.UUID, membership *uuid.UUID) (festauthz.Role, *uuid.UUID, error) {
	var rawRole string
	var deptID *uuid.UUID
	err := tx.QueryRow(ctx, `
		SELECT fest_role::text, department_id
		FROM fest_members
		WHERE fest_id = $1 AND user_id = $2 AND active = true AND ($3::uuid IS NULL OR id=$3)
		ORDER BY CASE fest_role::text
			WHEN 'SRC_2YR' THEN 5
			WHEN 'SRC_1YR' THEN 4
			WHEN 'SRC' THEN 4
			WHEN 'HEAD' THEN 3
			WHEN 'SUBHEAD' THEN 2
			WHEN 'VOLUNTEER' THEN 1
			ELSE 0 END DESC
		LIMIT 1
	`, festID, targetUserID, membership).Scan(&rawRole, &deptID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil, httputil.BadRequest("Assignee must be an active fest member")
	}
	if err != nil {
		return "", nil, err
	}
	r, ok := festauthz.NormalizeRole(rawRole)
	if !ok {
		return "", nil, httputil.BadRequest("Invalid assignee role")
	}
	return r, deptID, nil
}

type taskDTO struct {
	Checklist      []taskStep `json:"checklist"`
	Dependency     *uuid.UUID `json:"dependsOn"`
	Ready          bool       `json:"ready"`
	ID             uuid.UUID  `json:"id"`
	FestID         uuid.UUID  `json:"festId"`
	Title          string     `json:"title"`
	Description    string     `json:"description"`
	Status         string     `json:"status"`
	Priority       string     `json:"priority"`
	CreatedBy      uuid.UUID  `json:"createdBy"`
	CreatorName    string     `json:"creatorName"`
	AssignedTo     uuid.UUID  `json:"assignedTo"`
	AssigneeName   string     `json:"assigneeName"`
	DepartmentID   *uuid.UUID `json:"departmentId"`
	DepartmentName *string    `json:"departmentName"`
	EventID        *uuid.UUID `json:"eventId"`
	EventTitle     *string    `json:"eventTitle"`
	Location       *string    `json:"location"`
	DueAt          *time.Time `json:"dueAt"`
	CompletedAt    *time.Time `json:"completedAt"`
	CompletionNote *string    `json:"completionNote"`
	Version        int        `json:"version"`
	IsOverdue      bool       `json:"isOverdue"`
	CreatedAt      time.Time  `json:"createdAt"`
	UpdatedAt      time.Time  `json:"updatedAt"`
}

const taskSelectCols = `
	t.id, t.fest_id, t.title, t.description, t.status, t.priority,
	t.created_by, COALESCE(cu.full_name, cu.email, ''),
	t.assigned_to, COALESCE(au.full_name, au.email, ''),
	t.department_id, d.name, t.event_id, e.title,
	t.location, t.due_at, t.completed_at, t.completion_note,
	t.version, t.created_at, t.updated_at,t.checklist,t.depends_on,CASE WHEN t.depends_on IS NULL THEN true ELSE public.tekron_task_ready(t.id) END
`

func scanTask(row pgx.Row) (taskDTO, error) {
	var t taskDTO
	err := row.Scan(
		&t.ID, &t.FestID, &t.Title, &t.Description, &t.Status, &t.Priority,
		&t.CreatedBy, &t.CreatorName,
		&t.AssignedTo, &t.AssigneeName,
		&t.DepartmentID, &t.DepartmentName, &t.EventID, &t.EventTitle,
		&t.Location, &t.DueAt, &t.CompletedAt, &t.CompletionNote,
		&t.Version, &t.CreatedAt, &t.UpdatedAt, &t.Checklist, &t.Dependency, &t.Ready,
	)
	if err == nil && t.DueAt != nil && t.Status != StatusCompleted && t.Status != StatusCancelled {
		t.IsOverdue = time.Now().UTC().After(*t.DueAt)
	}
	return t, err
}

func (h *Handler) getOverview(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	festSlug := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("festSlug")))
	if festSlug == "" {
		festSlug = "tekron"
	}
	ctx := r.Context()
	var (
		total, open, inProg, blocked, completed, cancelled, overdue, mineOpen int
		canCreate                                                             bool
	)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, festSlug)
		if errors.Is(fErr, pgx.ErrNoRows) {
			return httputil.NotFound("Fest not found")
		}
		if fErr != nil {
			return fErr
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		role, ok := primaryRoleForFest(subj, f.ID)
		if !ok {
			return httputil.Forbidden("Staff role required")
		}
		canCreate = role == festauthz.RoleSRC2YR || role == festauthz.RoleSRC1YR || role == festauthz.RoleHEAD
		if !canCreate && role == festauthz.RoleSUBHEAD {
			for _, m := range subj.Memberships {
				if m.FestID == f.ID && m.Role == festauthz.RoleSUBHEAD && m.CanManageVolunteers {
					canCreate = true
					break
				}
			}
		}
		// RLS strictly filters staff_tasks to the caller's authorised scope.
		return tx.QueryRow(ctx, `
			SELECT
				COUNT(*)::int,
				COUNT(*) FILTER (WHERE status = 'OPEN')::int,
				COUNT(*) FILTER (WHERE status = 'IN_PROGRESS')::int,
				COUNT(*) FILTER (WHERE status = 'BLOCKED')::int,
				COUNT(*) FILTER (WHERE status = 'COMPLETED')::int,
				COUNT(*) FILTER (WHERE status = 'CANCELLED')::int,
				COUNT(*) FILTER (WHERE due_at IS NOT NULL AND due_at < NOW() AND status NOT IN ('COMPLETED', 'CANCELLED'))::int,
				COUNT(*) FILTER (WHERE assigned_to = $2 AND status NOT IN ('COMPLETED', 'CANCELLED'))::int
			FROM staff_tasks
			WHERE fest_id = $1
		`, f.ID, uid).Scan(&total, &open, &inProg, &blocked, &completed, &cancelled, &overdue, &mineOpen)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"total":      total,
		"open":       open,
		"inProgress": inProg,
		"blocked":    blocked,
		"completed":  completed,
		"cancelled":  cancelled,
		"overdue":    overdue,
		"mineOpen":   mineOpen,
		"canCreate":  canCreate,
	})
}

func (h *Handler) listTasks(w http.ResponseWriter, r *http.Request) {
	params := r.URL.Query()
	offset, _ := strconv.Atoi(params.Get("offset"))
	if offset < 0 || offset > 1000000 || len(params.Get("q")) > 120 {
		httputil.HandleError(w, httputil.BadRequest("Invalid staff list filter"))
		return
	}
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	festSlug := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("festSlug")))
	if festSlug == "" {
		festSlug = "tekron"
	}
	scope := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("scope")))
	statusFilter := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("status")))
	overdueOnly := r.URL.Query().Get("overdue") == "true"

	ctx := r.Context()
	tasks := make([]taskDTO, 0, 32)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, festSlug)
		if errors.Is(fErr, pgx.ErrNoRows) {
			return httputil.NotFound("Fest not found")
		}
		if fErr != nil {
			return fErr
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if _, ok := primaryRoleForFest(subj, f.ID); !ok {
			return httputil.Forbidden("Staff role required")
		}
		// RLS enforces exact visibility; scope=mine narrows to caller's own tasks.
		rows, qErr := tx.Query(ctx, `
			SELECT `+taskSelectCols+`
			FROM staff_tasks t
			LEFT JOIN users cu ON cu.id = t.created_by
			LEFT JOIN users au ON au.id = t.assigned_to
			LEFT JOIN departments d ON d.id = t.department_id
			LEFT JOIN events e ON e.id = t.event_id
			WHERE t.fest_id = $1 AND ($6::text='' OR strpos(lower(t.title),lower($6))>0) AND ($7::text='' OR t.id::text=$7) AND ($8::text='' OR t.event_id::text=$8)
			  AND ($2 <> 'mine' OR t.assigned_to = $3)
			  AND ($4 = '' OR t.status = $4)
			  AND ($5 = false OR (t.due_at IS NOT NULL AND t.due_at < NOW() AND t.status NOT IN ('COMPLETED', 'CANCELLED')))
			ORDER BY
			  CASE t.priority WHEN 'URGENT' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'NORMAL' THEN 3 ELSE 4 END,
			  t.due_at ASC NULLS LAST,
			  t.created_at DESC,t.id LIMIT 200 OFFSET $9
		`, f.ID, scope, uid, statusFilter, overdueOnly, params.Get("q"), params.Get("record"), params.Get("eventId"), offset)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			dto, sErr := scanTask(rows)
			if sErr != nil {
				return sErr
			}
			tasks = append(tasks, dto)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"tasks": tasks})
}

func (h *Handler) createTask(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		FestSlug    string     `json:"festSlug"`
		Checklist   []string   `json:"checklist"`
		Dependency  string     `json:"dependsOn"`
		Title       string     `json:"title"`
		Description string     `json:"description"`
		Priority    string     `json:"priority"`
		Membership  *uuid.UUID `json:"membershipId"`
		AssignedTo  string     `json:"assignedTo"`
		EventID     *string    `json:"eventId"`
		Location    *string    `json:"location"`
		DueAt       *time.Time `json:"dueAt"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	title := strings.TrimSpace(body.Title)
	if n := utf8.RuneCountInString(title); n < 3 || n > 160 {
		httputil.HandleError(w, httputil.BadRequest("title must be 3–160 characters"))
		return
	}
	priority := strings.ToUpper(strings.TrimSpace(body.Priority))
	if priority == "" {
		priority = PriorityNormal
	}
	if !validPriority(priority) {
		httputil.HandleError(w, httputil.BadRequest("priority must be LOW, NORMAL, HIGH, or URGENT"))
		return
	}
	assigneeID, pErr := uuid.Parse(strings.TrimSpace(body.AssignedTo))
	if pErr != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid assignedTo UUID is required"))
		return
	}
	var eventID *uuid.UUID
	if body.EventID != nil && strings.TrimSpace(*body.EventID) != "" {
		ev, eErr := uuid.Parse(strings.TrimSpace(*body.EventID))
		if eErr != nil {
			httputil.HandleError(w, httputil.BadRequest("Invalid eventId"))
			return
		}
		eventID = &ev
	}
	festSlug := strings.ToLower(strings.TrimSpace(body.FestSlug))
	if festSlug == "" {
		festSlug = "tekron"
	}

	ctx := r.Context()
	var created taskDTO
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, festSlug)
		if errors.Is(fErr, pgx.ErrNoRows) {
			return httputil.NotFound("Fest not found")
		}
		if fErr != nil {
			return fErr
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		actorRole, ok := primaryRoleForFest(subj, f.ID)
		if !ok {
			return httputil.Forbidden("Staff role required")
		}

		// Authoritative assignee role & department from DB (ignore any client departmentId).
		targetRole, targetDept, tErr := h.resolveTargetMember(ctx, tx, f.ID, assigneeID, body.Membership)
		if tErr != nil {
			return tErr
		}
		if !canAssignTargetRole(subj, f.ID, targetDept, targetRole) {
			return httputil.Forbidden("Insufficient permission to assign tasks to this staff member")
		}

		if ok, err := festauthz.AssignedToEvent(ctx, tx, f.ID, targetDept, eventID, assigneeID); err != nil {
			return err
		} else if !ok {
			return httputil.BadRequest("Assignee must be active on this department's event")
		}

		steps, err := taskSteps(body.Checklist, nil)
		if err != nil {
			return err
		}
		stepsJSON, err := json.Marshal(steps)
		if err != nil {
			return err
		}
		var prerequisite *uuid.UUID
		if body.Dependency != "" {
			prerequisite, err = validateDependency(ctx, tx, f.ID, uuid.Nil, targetDept, body.Dependency)
			if err != nil {
				return err
			}
		}
		row := tx.QueryRow(ctx, `
 INSERT INTO staff_tasks (fest_id, title, description, status, priority, created_by, assigned_to, department_id, event_id, location, due_at,checklist,depends_on)
			VALUES ($1, $2, $3, 'OPEN', $4, $5, $6, $7, $8, $9, $10,$11::jsonb,$12)
			RETURNING id
		`, f.ID, title, strings.TrimSpace(body.Description), priority, uid, assigneeID, targetDept, eventID, body.Location, body.DueAt, string(stepsJSON), prerequisite)
		var newID uuid.UUID
		if err := row.Scan(&newID); err != nil {
			return err
		}

		if err := recordActivity(ctx, tx, newID, uid, string(actorRole), "TASK_CREATED", nil, map[string]any{
			"title":      title,
			"priority":   priority,
			"assignedTo": assigneeID,
			"status":     StatusOpen,
		}, nil); err != nil {
			return err
		}

		created, err = scanTask(tx.QueryRow(ctx, `
			SELECT `+taskSelectCols+`
			FROM staff_tasks t
			LEFT JOIN users cu ON cu.id = t.created_by
			LEFT JOIN users au ON au.id = t.assigned_to
			LEFT JOIN departments d ON d.id = t.department_id
			LEFT JOIN events e ON e.id = t.event_id
			WHERE t.id = $1
		`, newID))
		return err
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, created)
}

func (h *Handler) getTask(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	taskID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var dto taskDTO
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var qErr error
		dto, qErr = scanTask(tx.QueryRow(ctx, `
			SELECT `+taskSelectCols+`
			FROM staff_tasks t
			LEFT JOIN users cu ON cu.id = t.created_by
			LEFT JOIN users au ON au.id = t.assigned_to
			LEFT JOIN departments d ON d.id = t.department_id
			LEFT JOIN events e ON e.id = t.event_id
			WHERE t.id = $1
		`, taskID))
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Task not found")
		}
		return qErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, dto)
}

func (h *Handler) updateTask(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	taskID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Title       *string    `json:"title"`
		Checklist   *[]string  `json:"checklist"`
		Dependency  *string    `json:"dependsOn"`
		Description *string    `json:"description"`
		Priority    *string    `json:"priority"`
		Location    *string    `json:"location"`
		DueAt       *time.Time `json:"dueAt"`
		Version     *int       `json:"version"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	ctx := r.Context()
	var updated taskDTO
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		var deptID *uuid.UUID
		var curVer int
		var curTitle, curDesc, curPrio string
		var steps []taskStep
		var prerequisite *uuid.UUID
		var curLoc *string
		var curDue *time.Time
		if qErr := tx.QueryRow(ctx, `
			SELECT fest_id, department_id, version, title, description, priority, location, due_at,checklist,depends_on
			FROM staff_tasks WHERE id = $1 FOR UPDATE
		`, taskID).Scan(&festID, &deptID, &curVer, &curTitle, &curDesc, &curPrio, &curLoc, &curDue, &steps, &prerequisite); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Task not found")
			}
			return qErr
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !canManageTask(subj, festID, deptID) {
			return httputil.Forbidden("Insufficient permission to edit this task")
		}
		if body.Version != nil && *body.Version != curVer {
			return httputil.Conflict("VERSION_CONFLICT", "Task was updated by another user; refresh and retry")
		}
		if body.Checklist != nil {
			next, err := taskSteps(*body.Checklist, steps)
			if err != nil {
				return err
			}
			steps = next
		}
		if body.Dependency != nil {
			next, err := validateDependency(ctx, tx, festID, taskID, deptID, *body.Dependency)
			if err != nil {
				return err
			}
			prerequisite = next
		}
		newTitle := curTitle
		if body.Title != nil {
			newTitle = strings.TrimSpace(*body.Title)
			if n := utf8.RuneCountInString(newTitle); n < 3 || n > 160 {
				return httputil.BadRequest("title must be 3–160 characters")
			}
		}
		newDesc := curDesc
		if body.Description != nil {
			newDesc = strings.TrimSpace(*body.Description)
		}
		newPrio := curPrio
		if body.Priority != nil {
			p := strings.ToUpper(strings.TrimSpace(*body.Priority))
			if !validPriority(p) {
				return httputil.BadRequest("Invalid priority")
			}
			newPrio = p
		}
		newLoc := curLoc
		if body.Location != nil {
			newLoc = body.Location
		}
		newDue := curDue
		if body.DueAt != nil {
			newDue = body.DueAt
		}
		stepsJSON, mErr := json.Marshal(steps)
		if mErr != nil {
			return mErr
		}
		if _, uErr := tx.Exec(ctx, `
			UPDATE staff_tasks
			SET title = $2, description = $3, priority = $4, location = $5, due_at = $6,checklist=$7::jsonb,depends_on=$8,
			    version = version + 1, updated_at = NOW()
			WHERE id = $1
		`, taskID, newTitle, newDesc, newPrio, newLoc, newDue, string(stepsJSON), prerequisite); uErr != nil {
			return uErr
		}
		actorRole, _ := primaryRoleForFest(subj, festID)
		if err := recordActivity(ctx, tx, taskID, uid, string(actorRole), "TASK_UPDATED",
			map[string]any{"title": curTitle, "description": curDesc, "location": curLoc, "priority": curPrio, "dueAt": curDue},
			map[string]any{"title": newTitle, "description": newDesc, "location": newLoc, "priority": newPrio, "dueAt": newDue},
			nil,
		); err != nil {
			return err
		}
		var scanErr error
		updated, scanErr = scanTask(tx.QueryRow(ctx, `
			SELECT `+taskSelectCols+`
			FROM staff_tasks t
			LEFT JOIN users cu ON cu.id = t.created_by
			LEFT JOIN users au ON au.id = t.assigned_to
			LEFT JOIN departments d ON d.id = t.department_id
			LEFT JOIN events e ON e.id = t.event_id
			WHERE t.id = $1
		`, taskID))
		return scanErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, updated)
}

func (h *Handler) reassignTask(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	taskID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Membership *uuid.UUID `json:"membershipId"`
		AssignedTo string     `json:"assignedTo"`
		Note       *string    `json:"note"`
		Version    *int       `json:"version"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	newAssignee, pErr := uuid.Parse(strings.TrimSpace(body.AssignedTo))
	if pErr != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid assignedTo UUID is required"))
		return
	}
	ctx := r.Context()
	var updated taskDTO
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID, oldAssignee uuid.UUID
		var curVer int
		var eventID *uuid.UUID
		var deptID *uuid.UUID
		if qErr := tx.QueryRow(ctx, `SELECT fest_id, department_id, assigned_to,version,event_id FROM staff_tasks WHERE id = $1 FOR UPDATE`, taskID).Scan(&festID, &deptID, &oldAssignee, &curVer, &eventID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Task not found")
			}
			return qErr
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !canManageTask(subj, festID, deptID) {
			return httputil.Forbidden("Insufficient permission to reassign this task")
		}
		if body.Version != nil && *body.Version != curVer {
			return httputil.Conflict("VERSION_CONFLICT", "Task has changed. Refresh and retry.")
		}
		targetRole, targetDept, tErr := h.resolveTargetMember(ctx, tx, festID, newAssignee, body.Membership)
		if tErr != nil {
			return tErr
		}
		if !canAssignTargetRole(subj, festID, targetDept, targetRole) {
			return httputil.Forbidden("Insufficient permission to assign task to target member")
		}
		if ok, err := festauthz.AssignedToEvent(ctx, tx, festID, targetDept, eventID, newAssignee); err != nil {
			return err
		} else if !ok {
			return httputil.Forbidden("Assignee must be active on this event")
		}
		if _, uErr := tx.Exec(ctx, `
            UPDATE staff_tasks SET assigned_to = $2, department_id = $3, version = version + 1, updated_at = NOW() WHERE id = $1
		`, taskID, newAssignee, targetDept); uErr != nil {
			return uErr
		}
		actorRole, _ := primaryRoleForFest(subj, festID)
		if err := recordActivity(ctx, tx, taskID, uid, string(actorRole), "TASK_REASSIGNED",
			map[string]any{"assignedTo": oldAssignee},
			map[string]any{"assignedTo": newAssignee},
			body.Note,
		); err != nil {
			return err
		}
		var scanErr error
		updated, scanErr = scanTask(tx.QueryRow(ctx, `
			SELECT `+taskSelectCols+`
			FROM staff_tasks t
			LEFT JOIN users cu ON cu.id = t.created_by
			LEFT JOIN users au ON au.id = t.assigned_to
			LEFT JOIN departments d ON d.id = t.department_id
			LEFT JOIN events e ON e.id = t.event_id
			WHERE t.id = $1
		`, taskID))
		return scanErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, updated)
}

func (h *Handler) updateStatus(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	taskID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Status  string  `json:"status"`
		Toggle  *int    `json:"toggle"`
		Note    *string `json:"note"`
		Version *int    `json:"version"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	newStatus := strings.ToUpper(strings.TrimSpace(body.Status))
	if !validStatus(newStatus) {
		httputil.HandleError(w, httputil.BadRequest("Invalid task status"))
		return
	}
	ctx := r.Context()
	var updated taskDTO
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID, assigneeID uuid.UUID
		var deptID *uuid.UUID
		var curStatus string
		var steps []taskStep
		var curVer int
		var eventID *uuid.UUID
		if qErr := tx.QueryRow(ctx, `SELECT fest_id, department_id, assigned_to, status,version,event_id,checklist FROM staff_tasks WHERE id = $1 FOR UPDATE`, taskID).Scan(&festID, &deptID, &assigneeID, &curStatus, &curVer, &eventID, &steps); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Task not found")
			}
			return qErr
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		isManager := canManageTask(subj, festID, deptID)
		isOwner := false
		if !isManager && assigneeID == uid {
			for _, m := range subj.Memberships {
				if m.FestID == festID && ((deptID == nil && m.DepartmentID == nil) || (deptID != nil && m.DepartmentID != nil && *deptID == *m.DepartmentID)) {
					ok, err := festauthz.AssignedToEvent(ctx, tx, festID, deptID, eventID, uid)
					if err != nil {
						return err
					}
					isOwner = ok
					break
				}
			}
		}
		if !isManager && !isOwner {
			return httputil.Forbidden("Insufficient permission to update this task status")
		}
		// Only managers may cancel tasks.
		if newStatus == StatusCancelled && !isManager {
			return httputil.Forbidden("Only authorised managers can cancel tasks")
		}
		if body.Version != nil && *body.Version != curVer {
			return httputil.Conflict("VERSION_CONFLICT", "Task has changed. Refresh and retry.")
		}
		if curStatus == StatusCancelled && newStatus != curStatus && !isManager {
			return httputil.Forbidden("Only managers can reopen cancelled tasks")
		}
		if body.Toggle != nil {
			idx := *body.Toggle
			if body.Version == nil || newStatus != curStatus || idx < 0 || idx >= len(steps) || curStatus == StatusCancelled || curStatus == StatusCompleted {
				return httputil.BadRequest("Choose a current item on an open task")
			}
			steps[idx].Done = !steps[idx].Done
			stepsJSON, mErr := json.Marshal(steps)
			if mErr != nil {
				return mErr
			}
			if _, err := tx.Exec(ctx, `UPDATE staff_tasks SET checklist=$2::jsonb,version=version+1,updated_at=now() WHERE id=$1`, taskID, string(stepsJSON)); err != nil {
				return err
			}
			role, _ := primaryRoleForFest(subj, festID)
			if err := recordActivity(ctx, tx, taskID, uid, string(role), "TASK_UPDATED", nil, steps[idx], &steps[idx].Text); err != nil {
				return err
			}
		}
		if newStatus == StatusCompleted && curStatus != newStatus {
			for _, step := range steps {
				if !step.Done {
					return httputil.Conflict("CHECKLIST_PENDING", "Finish the checklist before completing this task.")
				}
			}
		}
		if (newStatus == StatusCompleted || newStatus == StatusInProgress) && curStatus != newStatus {
			var ready bool
			if err := tx.QueryRow(ctx, "SELECT public.tekron_task_ready($1)", taskID).Scan(&ready); err != nil {
				return err
			}
			if !ready {
				return httputil.Conflict("PREREQUISITE_PENDING", "Complete the prerequisite task first.")
			}
		}
		if newStatus == curStatus {
			var scanErr error
			updated, scanErr = scanTask(tx.QueryRow(ctx, `
				SELECT `+taskSelectCols+`
				FROM staff_tasks t
				LEFT JOIN users cu ON cu.id = t.created_by
				LEFT JOIN users au ON au.id = t.assigned_to
				LEFT JOIN departments d ON d.id = t.department_id
				LEFT JOIN events e ON e.id = t.event_id
				WHERE t.id = $1
			`, taskID))
			return scanErr
		}

		if _, uErr := tx.Exec(ctx, `
			UPDATE staff_tasks
			SET status = $2,
			    completed_at = CASE WHEN $2 = 'COMPLETED' THEN NOW() ELSE NULL END,
			    completion_note = CASE WHEN $2='COMPLETED' THEN $3::text END,
			    version = version + 1,
			    updated_at = NOW()
			WHERE id = $1
		`, taskID, newStatus, body.Note); uErr != nil {
			return uErr
		}
		actorRole, _ := primaryRoleForFest(subj, festID)
		if err := recordActivity(ctx, tx, taskID, uid, string(actorRole), "STATUS_CHANGED",
			map[string]any{"status": curStatus},
			map[string]any{"status": newStatus},
			body.Note,
		); err != nil {
			return err
		}
		var scanErr error
		updated, scanErr = scanTask(tx.QueryRow(ctx, `
			SELECT `+taskSelectCols+`
			FROM staff_tasks t
			LEFT JOIN users cu ON cu.id = t.created_by
			LEFT JOIN users au ON au.id = t.assigned_to
			LEFT JOIN departments d ON d.id = t.department_id
			LEFT JOIN events e ON e.id = t.event_id
			WHERE t.id = $1
		`, taskID))
		return scanErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, updated)
}

func (h *Handler) listActivity(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	taskID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	type actRow struct {
		ID            uuid.UUID       `json:"id"`
		TaskID        uuid.UUID       `json:"taskId"`
		ActorID       uuid.UUID       `json:"actorId"`
		ActorRole     string          `json:"actorRole"`
		Action        string          `json:"action"`
		PreviousValue json.RawMessage `json:"previousValue"`
		NewValue      json.RawMessage `json:"newValue"`
		Note          *string         `json:"note"`
		CreatedAt     time.Time       `json:"createdAt"`
	}
	out := make([]actRow, 0, 16)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		rows, qErr := tx.Query(ctx, `
			SELECT id, task_id, actor_id, actor_role, action,
			       COALESCE(previous_value, '{}'::jsonb), COALESCE(new_value, '{}'::jsonb), note, created_at
			FROM staff_task_activity
			WHERE task_id = $1
			ORDER BY created_at DESC
			LIMIT 100
		`, taskID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var a actRow
			if err := rows.Scan(&a.ID, &a.TaskID, &a.ActorID, &a.ActorRole, &a.Action, &a.PreviousValue, &a.NewValue, &a.Note, &a.CreatedAt); err != nil {
				return err
			}
			out = append(out, a)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"activity": out})
}
