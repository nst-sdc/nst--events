// Package staffshifts implements the shared Tekron 3.0 shift scheduling and
// staff attendance system across SRC_2YR, SRC_1YR, HEAD, SUBHEAD, and VOLUNTEER
// workspaces. Staff attendance is strictly isolated from participant check-ins.
package staffshifts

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
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

// Shift status constants.
const (
	StatusScheduled = "SCHEDULED"
	StatusCancelled = "CANCELLED"
	StatusCompleted = "COMPLETED"

	AttPresent = "PRESENT"
	AttLate    = "LATE"
	AttAbsent  = "ABSENT"
	AttExcused = "EXCUSED"

	ActionCheckIn  = "CHECK_IN"
	ActionCheckOut = "CHECK_OUT"
	ActionRecord   = "RECORD"
	ActionCorrect  = "CORRECT"
)

// Handler serves /v1/staff/shifts*.
type Handler struct {
	pool *database.AppPool
}

// NewHandler constructs a staffshifts Handler.
func NewHandler(pool *database.AppPool) *Handler {
	return &Handler{pool: pool}
}

// MountRoutes mounts shared shift and attendance endpoints under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	r.Route("/staff/shifts", func(sr chi.Router) {
		sr.Use(authn)
		sr.Get("/overview", h.getOverview)
		sr.Get("/attendance/my", h.listMyAttendance)
		sr.Get("/", h.listShifts)
		sr.Post("/", h.createShift)
		sr.Get("/{id}", h.getShift)
		sr.Patch("/{id}", h.updateShift)
		sr.Post("/{id}/assign", h.reassignShift)
		sr.Post("/{id}/attendance", h.recordAttendance)
		sr.Get("/{id}/audit", h.listAudit)
	})
}

func validShiftStatus(s string) bool {
	return s == StatusScheduled || s == StatusCancelled || s == StatusCompleted
}

func validAttendanceStatus(s string) bool {
	return s == AttPresent || s == AttLate || s == AttAbsent || s == AttExcused
}

func isSRC(subj festauthz.Subject, festID uuid.UUID) bool {
	for _, m := range subj.Memberships {
		if m.FestID == festID && (m.Role == festauthz.RoleSRC2YR || m.Role == festauthz.RoleSRC1YR) {
			return true
		}
	}
	return false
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

func canManageShift(subj festauthz.Subject, festID, deptID uuid.UUID) bool {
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
			if m.CanManageVolunteers && m.DepartmentID != nil && *m.DepartmentID == deptID {
				return true
			}
		}
	}
	return false
}

func canAssignTargetRole(subj festauthz.Subject, festID, deptID uuid.UUID, targetRole festauthz.Role) bool {
	for _, m := range subj.Memberships {
		if m.FestID != festID {
			continue
		}
		switch m.Role {
		case festauthz.RoleSRC2YR, festauthz.RoleSRC1YR:
			return true
		case festauthz.RoleHEAD:
			if m.DepartmentID != nil && *m.DepartmentID == deptID {
				return targetRole == festauthz.RoleSUBHEAD || targetRole == festauthz.RoleVOLUNTEER
			}
		case festauthz.RoleSUBHEAD:
			if m.CanManageVolunteers && m.DepartmentID != nil && *m.DepartmentID == deptID {
				return targetRole == festauthz.RoleVOLUNTEER
			}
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

func resolveTargetMember(ctx context.Context, tx pgx.Tx, festID, targetUserID uuid.UUID, department string) (festauthz.Role, *uuid.UUID, error) {
	var rawRole string
	var deptID *uuid.UUID
	err := tx.QueryRow(ctx, `
		SELECT fest_role::text, department_id
		FROM fest_members
		WHERE fest_id = $1 AND user_id = $2 AND active = true AND ($3::text='' OR department_id=nullif($3,'')::uuid)
		ORDER BY CASE fest_role::text
			WHEN 'SRC_2YR' THEN 5
			WHEN 'SRC_1YR' THEN 4
			WHEN 'SRC' THEN 4
			WHEN 'HEAD' THEN 3
			WHEN 'SUBHEAD' THEN 2
			WHEN 'VOLUNTEER' THEN 1
			ELSE 0 END DESC
		LIMIT 1
	`, festID, targetUserID, department).Scan(&rawRole, &deptID)
	if err != nil {
		return "", nil, err
	}
	role, ok := festauthz.NormalizeRole(rawRole)
	if !ok {
		return "", nil, errors.New("unsupported fest role")
	}
	return role, deptID, nil
}

func checkOverlap(ctx context.Context, tx pgx.Tx, festID, userID uuid.UUID, startsAt, endsAt time.Time, excludeShiftID *uuid.UUID) (bool, *uuid.UUID, error) {
	// Serialize concurrent scheduling for the same user.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 13))`, userID.String()); err != nil {
		return false, nil, err
	}
	var conflictID uuid.UUID
	var err error
	if excludeShiftID != nil {
		err = tx.QueryRow(ctx, `
			SELECT id FROM staff_shifts
			WHERE fest_id = $1 AND assigned_to = $2 AND status = 'SCHEDULED'
			  AND id <> $5
			  AND starts_at < $4 AND ends_at > $3
			LIMIT 1
		`, festID, userID, startsAt, endsAt, *excludeShiftID).Scan(&conflictID)
	} else {
		err = tx.QueryRow(ctx, `
			SELECT id FROM staff_shifts
			WHERE fest_id = $1 AND assigned_to = $2 AND status = 'SCHEDULED'
			  AND starts_at < $4 AND ends_at > $3
			LIMIT 1
		`, festID, userID, startsAt, endsAt).Scan(&conflictID)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil, nil
	}
	if err != nil {
		return false, nil, err
	}
	return true, &conflictID, nil
}

func recordAudit(ctx context.Context, tx pgx.Tx, shiftID uuid.UUID, attendanceID *uuid.UUID, actorID uuid.UUID, actorRole, action string, prev, next any, note *string) error {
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
		INSERT INTO staff_shift_audit (shift_id, attendance_id, actor_id, actor_role, action, previous_value, new_value, note)
		VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)
	`, shiftID, attendanceID, actorID, actorRole, action, prevJSON, nextJSON, note)
	return err
}

var errForbidden = errors.New("FORBIDDEN")

func (h *Handler) requireUser(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.WriteProblem(w, http.StatusUnauthorized, "UNAUTHENTICATED", "Sign in required")
		return uuid.Nil, false
	}
	return uid, true
}

type shiftAttendanceDTO struct {
	ID            string     `json:"id"`
	ShiftID       string     `json:"shiftId"`
	StaffUserID   string     `json:"staffUserId"`
	StaffName     string     `json:"staffName"`
	ExpectedStart time.Time  `json:"expectedStart"`
	ExpectedEnd   time.Time  `json:"expectedEnd"`
	CheckInAt     *time.Time `json:"checkInAt"`
	CheckOutAt    *time.Time `json:"checkOutAt"`
	Status        string     `json:"status"`
	RecordedBy    string     `json:"recordedBy"`
	Notes         *string    `json:"notes"`
	Version       int        `json:"version"`
	UpdatedAt     time.Time  `json:"updatedAt"`
}

type shiftDTO struct {
	ID             string              `json:"id"`
	FestID         string              `json:"festId"`
	DepartmentID   string              `json:"departmentId"`
	DepartmentName string              `json:"departmentName"`
	EventID        *string             `json:"eventId"`
	EventTitle     *string             `json:"eventTitle"`
	AssignedTo     string              `json:"assignedTo"`
	AssignedName   string              `json:"assignedName"`
	CreatedBy      string              `json:"createdBy"`
	SupervisorName string              `json:"supervisorName"`
	Title          string              `json:"title"`
	Description    string              `json:"description"`
	Venue          *string             `json:"venue"`
	Instructions   string              `json:"instructions"`
	StartsAt       time.Time           `json:"startsAt"`
	EndsAt         time.Time           `json:"endsAt"`
	Status         string              `json:"status"`
	Version        int                 `json:"version"`
	Attendance     *shiftAttendanceDTO `json:"attendance,omitempty"`
	CreatedAt      time.Time           `json:"createdAt"`
	UpdatedAt      time.Time           `json:"updatedAt"`
}

func (h *Handler) getOverview(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	festSlug := r.URL.Query().Get("festSlug")

	var out struct {
		FestID          string `json:"festId"`
		Role            string `json:"role"`
		CanManageShifts bool   `json:"canManageShifts"`
		CanOverride     bool   `json:"canOverrideOverlap"`
		TotalShifts     int    `json:"totalShifts"`
		Scheduled       int    `json:"scheduled"`
		Completed       int    `json:"completed"`
		Cancelled       int    `json:"cancelled"`
		MyUpcoming      int    `json:"myUpcoming"`
		PresentCount    int    `json:"presentCount"`
		LateCount       int    `json:"lateCount"`
		AbsentCount     int    `json:"absentCount"`
		ExcusedCount    int    `json:"excusedCount"`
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
		out.CanOverride = isSRC(subj, festID)
		for _, m := range subj.Memberships {
			if m.FestID != festID {
				continue
			}
			if m.Role == festauthz.RoleSRC2YR || m.Role == festauthz.RoleSRC1YR || m.Role == festauthz.RoleHEAD || (m.Role == festauthz.RoleSUBHEAD && m.CanManageVolunteers) {
				out.CanManageShifts = true
			}
		}

		if err := tx.QueryRow(r.Context(), `
			SELECT
				COUNT(*)::int,
				COUNT(*) FILTER (WHERE status = 'SCHEDULED')::int,
				COUNT(*) FILTER (WHERE status = 'COMPLETED')::int,
				COUNT(*) FILTER (WHERE status = 'CANCELLED')::int,
				COUNT(*) FILTER (WHERE assigned_to = $2 AND status = 'SCHEDULED' AND ends_at >= NOW())::int
			FROM staff_shifts
			WHERE fest_id = $1
		`, festID, userID).Scan(&out.TotalShifts, &out.Scheduled, &out.Completed, &out.Cancelled, &out.MyUpcoming); err != nil {
			return err
		}

		if err := tx.QueryRow(r.Context(), `
			SELECT
				COUNT(*) FILTER (WHERE status = 'PRESENT')::int,
				COUNT(*) FILTER (WHERE status = 'LATE')::int,
				COUNT(*) FILTER (WHERE status = 'ABSENT')::int,
				COUNT(*) FILTER (WHERE status = 'EXCUSED')::int
			FROM staff_shift_attendance
			WHERE fest_id = $1
		`, festID).Scan(&out.PresentCount, &out.LateCount, &out.AbsentCount, &out.ExcusedCount); err != nil {
			return err
		}
		return nil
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
		httputil.WriteProblem(w, http.StatusInternalServerError, "SHIFT_OVERVIEW_FAILED", "Failed to load shift overview")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) listShifts(w http.ResponseWriter, r *http.Request) {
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
	statusFilter := strings.ToUpper(strings.TrimSpace(q.Get("status")))
	deptFilter := strings.TrimSpace(q.Get("departmentId"))
	staffFilter := strings.TrimSpace(q.Get("assignedTo"))
	eventFilter := strings.TrimSpace(q.Get("eventId"))
	fromRaw := strings.TrimSpace(q.Get("from"))
	toRaw := strings.TrimSpace(q.Get("to"))

	var shifts []shiftDTO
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

		var where []string
		var args []any
		args = append(args, festID)
		where = append(where, "s.fest_id = $1")

		add := func(expr string, val string) {
			args = append(args, val)
			where = append(where, fmt.Sprintf(expr, len(args)))
		}
		if q := params.Get("q"); q != "" {
			add("strpos(lower(s.title),lower($%d))>0", q)
		}
		if record := params.Get("record"); record != "" {
			add("s.id::text=$%d", record)
		}
		if scope == "mine" {
			args = append(args, userID)
			where = append(where, "s.assigned_to = $"+itoa(len(args)))
		}
		if statusFilter != "" && validShiftStatus(statusFilter) {
			args = append(args, statusFilter)
			where = append(where, "s.status = $"+itoa(len(args)))
		}
		if deptFilter != "" {
			if id, perr := uuid.Parse(deptFilter); perr == nil {
				args = append(args, id)
				where = append(where, "s.department_id = $"+itoa(len(args)))
			}
		}
		if staffFilter != "" {
			if id, perr := uuid.Parse(staffFilter); perr == nil {
				args = append(args, id)
				where = append(where, "s.assigned_to = $"+itoa(len(args)))
			}
		}
		if eventFilter != "" {
			if id, perr := uuid.Parse(eventFilter); perr == nil {
				args = append(args, id)
				where = append(where, "s.event_id = $"+itoa(len(args)))
			}
		}
		if fromRaw != "" {
			if t, perr := time.Parse(time.RFC3339, fromRaw); perr == nil {
				args = append(args, t)
				where = append(where, "s.ends_at >= $"+itoa(len(args)))
			}
		}
		if toRaw != "" {
			if t, perr := time.Parse(time.RFC3339, toRaw); perr == nil {
				args = append(args, t)
				where = append(where, "s.starts_at <= $"+itoa(len(args)))
			}
		}

		query := `
			SELECT
				s.id, s.fest_id, s.department_id, COALESCE(d.name, ''),
				s.event_id, e.title,
				s.assigned_to, COALESCE(au.full_name, au.email, ''),
				s.created_by, COALESCE(cu.full_name, cu.email, ''),
				s.title, s.description, s.venue, s.instructions,
				s.starts_at, s.ends_at, s.status, s.version, s.created_at, s.updated_at,
				a.id, a.shift_id, a.staff_user_id, COALESCE(su.full_name, su.email, ''),
				a.expected_start, a.expected_end, a.check_in_at, a.check_out_at,
				a.status, a.recorded_by, a.notes, a.version, a.updated_at
			FROM staff_shifts s
			LEFT JOIN departments d ON d.id = s.department_id
			LEFT JOIN events e ON e.id = s.event_id
			LEFT JOIN users au ON au.id = s.assigned_to
			LEFT JOIN users cu ON cu.id = s.created_by
			LEFT JOIN staff_shift_attendance a ON a.shift_id = s.id AND a.staff_user_id = s.assigned_to
			LEFT JOIN users su ON su.id = a.staff_user_id
			WHERE ` + strings.Join(where, " AND ") + `
			ORDER BY s.starts_at ASC,s.id LIMIT 200 OFFSET ` + strconv.Itoa(offset) + `
		`

		rows, err := tx.Query(r.Context(), query, args...)
		if err != nil {
			return err
		}
		defer rows.Close()

		shifts = make([]shiftDTO, 0)
		for rows.Next() {
			var s shiftDTO
			var sid, fid, did, aid, cid uuid.UUID
			var eid *uuid.UUID
			var attID, attShiftID, attStaffID, attRecBy *uuid.UUID
			var attStaffName, attStatus *string
			var attExpStart, attExpEnd, attCheckIn, attCheckOut, attUpdated *time.Time
			var attNotes *string
			var attVer *int

			if err := rows.Scan(
				&sid, &fid, &did, &s.DepartmentName,
				&eid, &s.EventTitle,
				&aid, &s.AssignedName,
				&cid, &s.SupervisorName,
				&s.Title, &s.Description, &s.Venue, &s.Instructions,
				&s.StartsAt, &s.EndsAt, &s.Status, &s.Version, &s.CreatedAt, &s.UpdatedAt,
				&attID, &attShiftID, &attStaffID, &attStaffName,
				&attExpStart, &attExpEnd, &attCheckIn, &attCheckOut,
				&attStatus, &attRecBy, &attNotes, &attVer, &attUpdated,
			); err != nil {
				return err
			}
			s.ID = sid.String()
			s.FestID = fid.String()
			s.DepartmentID = did.String()
			s.AssignedTo = aid.String()
			s.CreatedBy = cid.String()
			if eid != nil {
				es := eid.String()
				s.EventID = &es
			}
			if attID != nil {
				s.Attendance = &shiftAttendanceDTO{
					ID:            attID.String(),
					ShiftID:       attShiftID.String(),
					StaffUserID:   attStaffID.String(),
					StaffName:     strOrEmpty(attStaffName),
					ExpectedStart: *attExpStart,
					ExpectedEnd:   *attExpEnd,
					CheckInAt:     attCheckIn,
					CheckOutAt:    attCheckOut,
					Status:        strOrEmpty(attStatus),
					RecordedBy:    attRecBy.String(),
					Notes:         attNotes,
					Version:       *attVer,
					UpdatedAt:     *attUpdated,
				}
			}
			shifts = append(shifts, s)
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
		httputil.WriteProblem(w, http.StatusInternalServerError, "SHIFT_LIST_FAILED", "Failed to list shifts")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"shifts": shifts})
}

func (h *Handler) createShift(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req struct {
		FestSlug        string  `json:"festSlug"`
		Title           string  `json:"title"`
		Description     string  `json:"description"`
		DepartmentID    string  `json:"departmentId"`
		EventID         *string `json:"eventId"`
		Venue           *string `json:"venue"`
		Instructions    string  `json:"instructions"`
		AssignedTo      string  `json:"assignedTo"`
		StartsAt        string  `json:"startsAt"`
		EndsAt          string  `json:"endsAt"`
		OverrideOverlap bool    `json:"overrideOverlap"`
		OverrideReason  string  `json:"overrideReason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}
	req.Title = strings.TrimSpace(req.Title)
	if len(req.Title) < 3 || len(req.Title) > 160 {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_TITLE", "Title must be between 3 and 160 characters")
		return
	}
	assignedID, err := uuid.Parse(req.AssignedTo)
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ASSIGNEE", "Valid assignedTo UUID required")
		return
	}
	startsAt, err := time.Parse(time.RFC3339, req.StartsAt)
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_START", "Valid RFC3339 startsAt required")
		return
	}
	endsAt, err := time.Parse(time.RFC3339, req.EndsAt)
	if err != nil || !endsAt.After(startsAt) {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_END", "endsAt must be after startsAt")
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
		ID      string `json:"id"`
		Version int    `json:"version"`
		Status  string `json:"status"`
	}
	errConflict := errors.New("SHIFT_OVERLAP")
	errBadEvent := errors.New("INVALID_EVENT")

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
		if !member {
			return errForbidden
		}

		targetRole, targetDeptID, err := resolveTargetMember(r.Context(), tx, festID, assignedID, strings.TrimSpace(req.DepartmentID))
		if err != nil {
			return errForbidden
		}
		var deptID uuid.UUID
		switch {
		case strings.TrimSpace(req.DepartmentID) != "":
			parsed, perr := uuid.Parse(strings.TrimSpace(req.DepartmentID))
			if perr != nil {
				return errors.New("INVALID_DEPT")
			}
			deptID = parsed
		case targetDeptID != nil:
			deptID = *targetDeptID
		default:
			return errors.New("INVALID_DEPT")
		}

		// Verify department belongs to this fest.
		var deptOK bool
		if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM departments WHERE id = $1 AND fest_id = $2)`, deptID, festID).Scan(&deptOK); err != nil || !deptOK {
			return errors.New("INVALID_DEPT")
		}
		if !canManageShift(subj, festID, deptID) {
			return errForbidden
		}
		if !canAssignTargetRole(subj, festID, deptID, targetRole) {
			return errForbidden
		}
		// Managers cannot assign staff outside the shift's department.
		if targetDeptID == nil || *targetDeptID != deptID {
			return errForbidden
		}

		if ok, err := festauthz.AssignedToEvent(r.Context(), tx, festID, &deptID, eventID, assignedID); err != nil {
			return err
		} else if !ok {
			return errBadEvent
		}

		overlap, _, err := checkOverlap(r.Context(), tx, festID, assignedID, startsAt, endsAt, nil)
		if err != nil {
			return err
		}
		overridden := false
		if overlap {
			if req.OverrideOverlap && isSRC(subj, festID) && strings.TrimSpace(req.OverrideReason) != "" {
				overridden = true
			} else {
				return errConflict
			}
		}

		var shiftID uuid.UUID
		var ver int
		if err := tx.QueryRow(r.Context(), `
			INSERT INTO staff_shifts (fest_id, department_id, event_id, assigned_to, created_by, title, description, venue, instructions, starts_at, ends_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
			RETURNING id, version
		`, festID, deptID, eventID, assignedID, userID, req.Title, strings.TrimSpace(req.Description), req.Venue, strings.TrimSpace(req.Instructions), startsAt, endsAt).Scan(&shiftID, &ver); err != nil {
			return err
		}

		if err := recordAudit(r.Context(), tx, shiftID, nil, userID, string(actorRole), "SHIFT_CREATED", nil, map[string]any{
			"title":        req.Title,
			"departmentId": deptID.String(),
			"assignedTo":   assignedID.String(),
			"startsAt":     startsAt,
			"endsAt":       endsAt,
		}, nil); err != nil {
			return err
		}
		if overridden {
			note := strings.TrimSpace(req.OverrideReason)
			if err := recordAudit(r.Context(), tx, shiftID, nil, userID, string(actorRole), "SHIFT_OVERLAP_OVERRIDE", nil, map[string]any{
				"assignedTo": assignedID.String(),
				"startsAt":   startsAt,
				"endsAt":     endsAt,
			}, &note); err != nil {
				return err
			}
		}
		resp.ID = shiftID.String()
		resp.Version = ver
		resp.Status = StatusScheduled
		return nil
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "FEST_NOT_FOUND", "Fest not found")
		return
	}
	if errors.Is(err, errForbidden) {
		httputil.WriteProblem(w, http.StatusForbidden, "FORBIDDEN", "Not authorised to create or assign this shift")
		return
	}
	if errors.Is(err, errConflict) {
		httputil.WriteProblem(w, http.StatusConflict, "SHIFT_OVERLAP", "Staff member already has an overlapping scheduled shift")
		return
	}
	if errors.Is(err, errBadEvent) {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_EVENT", "Event does not belong to this fest")
		return
	}
	if err != nil && err.Error() == "INVALID_DEPT" {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_DEPT", "Valid department belonging to this fest is required")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "SHIFT_CREATE_FAILED", "Failed to create shift")
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, resp)
}

func (h *Handler) getShift(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	shiftID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ID", "Invalid shift ID")
		return
	}
	var dto shiftDTO
	var attendanceHistory []shiftAttendanceDTO
	err = database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		var fid, did, aid, cid uuid.UUID
		var eid *uuid.UUID
		if err := tx.QueryRow(r.Context(), `
			SELECT s.id, s.fest_id, s.department_id, COALESCE(d.name,''),
			       s.event_id, e.title,
			       s.assigned_to, COALESCE(au.full_name, au.email,''),
			       s.created_by, COALESCE(cu.full_name, cu.email,''),
			       s.title, s.description, s.venue, s.instructions,
			       s.starts_at, s.ends_at, s.status, s.version, s.created_at, s.updated_at
			FROM staff_shifts s
			LEFT JOIN departments d ON d.id = s.department_id
			LEFT JOIN events e ON e.id = s.event_id
			LEFT JOIN users au ON au.id = s.assigned_to
			LEFT JOIN users cu ON cu.id = s.created_by
			WHERE s.id = $1
		`, shiftID).Scan(
			&shiftID, &fid, &did, &dto.DepartmentName,
			&eid, &dto.EventTitle,
			&aid, &dto.AssignedName,
			&cid, &dto.SupervisorName,
			&dto.Title, &dto.Description, &dto.Venue, &dto.Instructions,
			&dto.StartsAt, &dto.EndsAt, &dto.Status, &dto.Version, &dto.CreatedAt, &dto.UpdatedAt,
		); err != nil {
			return err
		}
		dto.ID = shiftID.String()
		dto.FestID = fid.String()
		dto.DepartmentID = did.String()
		dto.AssignedTo = aid.String()
		dto.CreatedBy = cid.String()
		if eid != nil {
			es := eid.String()
			dto.EventID = &es
		}

		rows, err := tx.Query(r.Context(), `
			SELECT a.id, a.shift_id, a.staff_user_id, COALESCE(u.full_name, u.email, ''),
			       a.expected_start, a.expected_end, a.check_in_at, a.check_out_at,
			       a.status, a.recorded_by, a.notes, a.version, a.updated_at
			FROM staff_shift_attendance a
			LEFT JOIN users u ON u.id = a.staff_user_id
			WHERE a.shift_id = $1
			ORDER BY a.created_at DESC
		`, shiftID)
		if err != nil {
			return err
		}
		defer rows.Close()
		attendanceHistory = make([]shiftAttendanceDTO, 0)
		for rows.Next() {
			var a shiftAttendanceDTO
			var id, sid, suid, rby uuid.UUID
			if err := rows.Scan(&id, &sid, &suid, &a.StaffName, &a.ExpectedStart, &a.ExpectedEnd, &a.CheckInAt, &a.CheckOutAt, &a.Status, &rby, &a.Notes, &a.Version, &a.UpdatedAt); err != nil {
				return err
			}
			a.ID = id.String()
			a.ShiftID = sid.String()
			a.StaffUserID = suid.String()
			a.RecordedBy = rby.String()
			if suid == aid && dto.Attendance == nil {
				cp := a
				dto.Attendance = &cp
			}
			attendanceHistory = append(attendanceHistory, a)
		}
		return rows.Err()
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "SHIFT_NOT_FOUND", "Shift not found")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "SHIFT_GET_FAILED", "Failed to load shift")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"shift": dto, "attendanceHistory": attendanceHistory})
}

func (h *Handler) updateShift(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	shiftID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ID", "Invalid shift ID")
		return
	}
	var req struct {
		Title           *string `json:"title"`
		Description     *string `json:"description"`
		Venue           *string `json:"venue"`
		Instructions    *string `json:"instructions"`
		StartsAt        *string `json:"startsAt"`
		EndsAt          *string `json:"endsAt"`
		Status          *string `json:"status"`
		Version         *int    `json:"version"`
		OverrideOverlap bool    `json:"overrideOverlap"`
		OverrideReason  string  `json:"overrideReason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}

	errConflict := errors.New("VERSION_CONFLICT")
	errOverlap := errors.New("SHIFT_OVERLAP")
	errBadTime := errors.New("INVALID_TIME")
	var newVer int
	err = database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		var festID, deptID, assignedID uuid.UUID
		var curTitle, curDesc, curInstr, curStatus string
		var curVenue *string
		var curStart, curEnd time.Time
		var curVer int
		if err := tx.QueryRow(r.Context(), `
			SELECT fest_id, department_id, assigned_to, title, description, venue, instructions, starts_at, ends_at, status, version
			FROM staff_shifts WHERE id = $1 FOR UPDATE
		`, shiftID).Scan(&festID, &deptID, &assignedID, &curTitle, &curDesc, &curVenue, &curInstr, &curStart, &curEnd, &curStatus, &curVer); err != nil {
			return err
		}
		subj, err := festauthz.LoadSubject(r.Context(), tx, userID)
		if err != nil {
			return err
		}
		if !canManageShift(subj, festID, deptID) {
			return errForbidden
		}
		actorRole, _ := primaryRoleForFest(subj, festID)
		if req.Version != nil && *req.Version != curVer {
			return errConflict
		}

		nextTitle := curTitle
		if req.Title != nil {
			nextTitle = strings.TrimSpace(*req.Title)
		}
		nextDesc := curDesc
		if req.Description != nil {
			nextDesc = strings.TrimSpace(*req.Description)
		}
		nextVenue := curVenue
		if req.Venue != nil {
			v := strings.TrimSpace(*req.Venue)
			nextVenue = &v
		}
		nextInstr := curInstr
		if req.Instructions != nil {
			nextInstr = strings.TrimSpace(*req.Instructions)
		}
		nextStatus := curStatus
		if req.Status != nil {
			st := strings.ToUpper(strings.TrimSpace(*req.Status))
			if !validShiftStatus(st) {
				return errBadTime
			}
			nextStatus = st
		}
		nextStart, nextEnd := curStart, curEnd
		if req.StartsAt != nil {
			t, perr := time.Parse(time.RFC3339, *req.StartsAt)
			if perr != nil {
				return errBadTime
			}
			nextStart = t
		}
		if req.EndsAt != nil {
			t, perr := time.Parse(time.RFC3339, *req.EndsAt)
			if perr != nil {
				return errBadTime
			}
			nextEnd = t
		}
		if !nextEnd.After(nextStart) {
			return errBadTime
		}

		overridden := false
		if nextStatus == StatusScheduled && (!nextStart.Equal(curStart) || !nextEnd.Equal(curEnd)) {
			overlap, _, oerr := checkOverlap(r.Context(), tx, festID, assignedID, nextStart, nextEnd, &shiftID)
			if oerr != nil {
				return oerr
			}
			if overlap {
				if req.OverrideOverlap && isSRC(subj, festID) && strings.TrimSpace(req.OverrideReason) != "" {
					overridden = true
				} else {
					return errOverlap
				}
			}
		}

		if err := tx.QueryRow(r.Context(), `
			UPDATE staff_shifts
			SET title = $2, description = $3, venue = $4, instructions = $5,
			    starts_at = $6, ends_at = $7, status = $8,
			    version = version + 1, updated_at = NOW()
			WHERE id = $1 AND version = $9
			RETURNING version
		`, shiftID, nextTitle, nextDesc, nextVenue, nextInstr, nextStart, nextEnd, nextStatus, curVer).Scan(&newVer); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errConflict
			}
			return err
		}

		action := "SHIFT_UPDATED"
		if nextStatus == StatusCancelled && curStatus != StatusCancelled {
			action = "SHIFT_CANCELLED"
		} else if nextStatus == StatusCompleted && curStatus != StatusCompleted {
			action = "SHIFT_COMPLETED"
		}
		if err := recordAudit(r.Context(), tx, shiftID, nil, userID, string(actorRole), action, map[string]any{
			"title": curTitle, "startsAt": curStart, "endsAt": curEnd, "status": curStatus,
		}, map[string]any{
			"title": nextTitle, "startsAt": nextStart, "endsAt": nextEnd, "status": nextStatus,
		}, nil); err != nil {
			return err
		}
		if overridden {
			note := strings.TrimSpace(req.OverrideReason)
			if err := recordAudit(r.Context(), tx, shiftID, nil, userID, string(actorRole), "SHIFT_OVERLAP_OVERRIDE", nil, map[string]any{
				"startsAt": nextStart, "endsAt": nextEnd,
			}, &note); err != nil {
				return err
			}
		}
		return nil
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "SHIFT_NOT_FOUND", "Shift not found")
		return
	}
	if errors.Is(err, errForbidden) {
		httputil.WriteProblem(w, http.StatusForbidden, "FORBIDDEN", "Not authorised to update this shift")
		return
	}
	if errors.Is(err, errConflict) {
		httputil.WriteProblem(w, http.StatusConflict, "VERSION_CONFLICT", "Shift was modified concurrently; please refresh")
		return
	}
	if errors.Is(err, errOverlap) {
		httputil.WriteProblem(w, http.StatusConflict, "SHIFT_OVERLAP", "Updated timing overlaps another scheduled shift for this staff member")
		return
	}
	if errors.Is(err, errBadTime) {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_SHIFT_INPUT", "Invalid shift timing or status")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "SHIFT_UPDATE_FAILED", "Failed to update shift")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"id": shiftID.String(), "version": newVer})
}

func (h *Handler) reassignShift(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	shiftID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ID", "Invalid shift ID")
		return
	}
	var req struct {
		Version         *int   `json:"version"`
		AssignedTo      string `json:"assignedTo"`
		Note            string `json:"note"`
		OverrideOverlap bool   `json:"overrideOverlap"`
		OverrideReason  string `json:"overrideReason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}
	newAssignee, err := uuid.Parse(req.AssignedTo)
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ASSIGNEE", "Valid assignedTo UUID required")
		return
	}

	errOverlap := errors.New("SHIFT_OVERLAP")
	errConflict := errors.New("VERSION_CONFLICT")
	var newVer int
	err = database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		var version int
		var festID, deptID, prevAssignee uuid.UUID
		var eventID *uuid.UUID
		var startsAt, endsAt time.Time
		var status string
		if err := tx.QueryRow(r.Context(), `
			SELECT fest_id, department_id, assigned_to, starts_at, ends_at, status, event_id, version
			FROM staff_shifts WHERE id = $1 FOR UPDATE
		`, shiftID).Scan(&festID, &deptID, &prevAssignee, &startsAt, &endsAt, &status, &eventID, &version); err != nil {
			return err
		}
		subj, err := festauthz.LoadSubject(r.Context(), tx, userID)
		if err != nil {
			return err
		}
		if !canManageShift(subj, festID, deptID) {
			return errForbidden
		}
		if req.Version != nil && *req.Version != version {
			return errConflict
		}
		targetRole, targetDeptID, err := resolveTargetMember(r.Context(), tx, festID, newAssignee, deptID.String())
		if err != nil {
			return errForbidden
		}
		if !canAssignTargetRole(subj, festID, deptID, targetRole) {
			return errForbidden
		}
		if targetDeptID == nil || *targetDeptID != deptID {
			return errForbidden
		}

		overridden := false
		if ok, err := festauthz.AssignedToEvent(r.Context(), tx, festID, &deptID, eventID, newAssignee); err != nil {
			return err
		} else if !ok {
			return errForbidden
		}
		if status == StatusScheduled {
			overlap, _, oerr := checkOverlap(r.Context(), tx, festID, newAssignee, startsAt, endsAt, &shiftID)
			if oerr != nil {
				return oerr
			}
			if overlap {
				if req.OverrideOverlap && isSRC(subj, festID) && strings.TrimSpace(req.OverrideReason) != "" {
					overridden = true
				} else {
					return errOverlap
				}
			}
		}

		if err := tx.QueryRow(r.Context(), `
			UPDATE staff_shifts SET assigned_to = $2, version = version + 1, updated_at = NOW()
			WHERE id = $1 RETURNING version
		`, shiftID, newAssignee).Scan(&newVer); err != nil {
			return err
		}
		actorRole, _ := primaryRoleForFest(subj, festID)
		var note *string
		if s := strings.TrimSpace(req.Note); s != "" {
			note = &s
		}
		if err := recordAudit(r.Context(), tx, shiftID, nil, userID, string(actorRole), "SHIFT_REASSIGNED",
			map[string]any{"assignedTo": prevAssignee.String()},
			map[string]any{"assignedTo": newAssignee.String()},
			note,
		); err != nil {
			return err
		}
		if overridden {
			on := strings.TrimSpace(req.OverrideReason)
			if err := recordAudit(r.Context(), tx, shiftID, nil, userID, string(actorRole), "SHIFT_OVERLAP_OVERRIDE", nil,
				map[string]any{"assignedTo": newAssignee.String(), "startsAt": startsAt, "endsAt": endsAt}, &on); err != nil {
				return err
			}
		}
		return nil
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "SHIFT_NOT_FOUND", "Shift not found")
		return
	}
	if errors.Is(err, errConflict) {
		httputil.WriteProblem(w, http.StatusConflict, "VERSION_CONFLICT", "Shift was modified concurrently. Review the latest assignment and try again.")
		return
	}
	if errors.Is(err, errForbidden) {
		httputil.WriteProblem(w, http.StatusForbidden, "FORBIDDEN", "Not authorised to reassign this shift")
		return
	}
	if errors.Is(err, errOverlap) {
		httputil.WriteProblem(w, http.StatusConflict, "SHIFT_OVERLAP", "Assignee already has an overlapping scheduled shift")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "SHIFT_REASSIGN_FAILED", "Failed to reassign shift")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"id": shiftID.String(), "version": newVer, "assignedTo": newAssignee.String()})
}

func (h *Handler) recordAttendance(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	shiftID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ID", "Invalid shift ID")
		return
	}
	var req struct {
		Action      string  `json:"action"`
		StaffUserID *string `json:"staffUserId"`
		Status      *string `json:"status"`
		CheckInAt   *string `json:"checkInAt"`
		CheckOutAt  *string `json:"checkOutAt"`
		Notes       *string `json:"notes"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}
	action := strings.ToUpper(strings.TrimSpace(req.Action))
	if action != ActionCheckIn && action != ActionCheckOut && action != ActionRecord && action != ActionCorrect {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ACTION", "action must be CHECK_IN, CHECK_OUT, RECORD, or CORRECT")
		return
	}

	errStaff := errors.New("invalid staff")
	errClosed := errors.New("inactive shift")
	errDupIn := errors.New("ALREADY_CHECKED_IN")
	errNotIn := errors.New("NOT_CHECKED_IN")
	errDupOut := errors.New("ALREADY_CHECKED_OUT")
	errBadCheckout := errors.New("INVALID_CHECKOUT")
	errBadStatus := errors.New("INVALID_STATUS")
	var dto shiftAttendanceDTO

	err = database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		var festID, deptID, assignedID uuid.UUID
		var startsAt, endsAt time.Time
		var eventID *uuid.UUID
		var shiftStatus string
		if err := tx.QueryRow(r.Context(), `
			SELECT fest_id, department_id, assigned_to, starts_at, ends_at,event_id,status
			FROM staff_shifts WHERE id = $1
		`, shiftID).Scan(&festID, &deptID, &assignedID, &startsAt, &endsAt, &eventID, &shiftStatus); err != nil {
			return err
		}
		subj, err := festauthz.LoadSubject(r.Context(), tx, userID)
		if err != nil {
			return err
		}
		if !canManageShift(subj, festID, deptID) {
			return errForbidden
		}
		actorRole, _ := primaryRoleForFest(subj, festID)

		// Serialize with reassignment and concurrent first attendance inserts.
		if err := tx.QueryRow(r.Context(), `SELECT assigned_to,starts_at,ends_at,event_id,status FROM staff_shifts
             WHERE id=$1 AND fest_id=$2 AND department_id=$3 FOR UPDATE`, shiftID, festID, deptID).Scan(&assignedID, &startsAt, &endsAt, &eventID, &shiftStatus); err != nil {
			return err
		}
		if shiftStatus == StatusCancelled || (shiftStatus == StatusCompleted && action != ActionCorrect) {
			return errClosed
		}
		staffID := assignedID
		if req.StaffUserID != nil && strings.TrimSpace(*req.StaffUserID) != "" {
			parsed, perr := uuid.Parse(strings.TrimSpace(*req.StaffUserID))
			if perr != nil {
				return errStaff
			}
			if parsed != assignedID {
				return errForbidden
			}
		}

		role, dept, err := resolveTargetMember(r.Context(), tx, festID, staffID, deptID.String())
		if errors.Is(err, pgx.ErrNoRows) {
			return errForbidden
		}
		if err != nil {
			return err
		}
		if dept == nil || *dept != deptID || !canAssignTargetRole(subj, festID, deptID, role) {
			return errForbidden
		}
		if ok, err := festauthz.AssignedToEvent(r.Context(), tx, festID, &deptID, eventID, staffID); err != nil {
			return err
		} else if !ok {
			return errForbidden
		}
		// Load existing attendance record if any.
		var curID uuid.UUID
		var curIn, curOut *time.Time
		var curStatus string
		var curNotes *string
		var curVer int
		exists := true
		err = tx.QueryRow(r.Context(), `
			SELECT id, check_in_at, check_out_at, status, notes, version
			FROM staff_shift_attendance
			WHERE shift_id = $1 AND staff_user_id = $2
		`, shiftID, staffID).Scan(&curID, &curIn, &curOut, &curStatus, &curNotes, &curVer)
		if errors.Is(err, pgx.ErrNoRows) {
			exists = false
		} else if err != nil {
			return err
		}

		parseOptTime := func(raw *string) (*time.Time, error) {
			if raw == nil || strings.TrimSpace(*raw) == "" {
				return nil, nil
			}
			t, perr := time.Parse(time.RFC3339, strings.TrimSpace(*raw))
			if perr != nil {
				return nil, perr
			}
			return &t, nil
		}
		reqIn, err := parseOptTime(req.CheckInAt)
		if err != nil {
			return errBadCheckout
		}
		reqOut, err := parseOptTime(req.CheckOutAt)
		if err != nil {
			return errBadCheckout
		}

		now := time.Now().UTC()
		nextIn, nextOut := curIn, curOut
		nextStatus := curStatus
		nextNotes := curNotes
		if req.Notes != nil {
			n := strings.TrimSpace(*req.Notes)
			nextNotes = &n
		}

		var auditAction string
		var prevSnap any
		if exists {
			prevSnap = map[string]any{"status": curStatus, "checkInAt": curIn, "checkOutAt": curOut, "notes": curNotes}
		}

		switch action {
		case ActionCheckIn:
			if exists && curIn != nil {
				return errDupIn
			}
			inTime := now
			if reqIn != nil {
				inTime = *reqIn
			}
			nextIn = &inTime
			switch {
			case req.Status != nil && strings.TrimSpace(*req.Status) != "":
				st := strings.ToUpper(strings.TrimSpace(*req.Status))
				if !validAttendanceStatus(st) {
					return errBadStatus
				}
				nextStatus = st
			case inTime.After(startsAt.Add(15 * time.Minute)):
				nextStatus = AttLate
			default:
				nextStatus = AttPresent
			}
			auditAction = "ATTENDANCE_CHECKIN"

		case ActionCheckOut:
			if !exists || curIn == nil {
				return errNotIn
			}
			if curOut != nil {
				return errDupOut
			}
			outTime := now
			if reqOut != nil {
				outTime = *reqOut
			}
			if outTime.Before(*curIn) {
				return errBadCheckout
			}
			nextOut = &outTime
			auditAction = "ATTENDANCE_CHECKOUT"

		case ActionRecord, ActionCorrect:
			if req.Status != nil && strings.TrimSpace(*req.Status) != "" {
				st := strings.ToUpper(strings.TrimSpace(*req.Status))
				if !validAttendanceStatus(st) {
					return errBadStatus
				}
				nextStatus = st
			} else if !exists {
				return errBadStatus
			}
			if reqIn != nil {
				nextIn = reqIn
			}
			if reqOut != nil {
				nextOut = reqOut
			}
			if nextOut != nil && nextIn == nil {
				return errNotIn
			}
			if nextOut != nil && nextIn != nil && nextOut.Before(*nextIn) {
				return errBadCheckout
			}
			if action == ActionCorrect || exists {
				auditAction = "ATTENDANCE_CORRECTED"
			} else {
				auditAction = "ATTENDANCE_RECORDED"
			}
		}

		var attID uuid.UUID
		var outVer int
		var updatedAt time.Time
		if !exists {
			err = tx.QueryRow(r.Context(), `
				INSERT INTO staff_shift_attendance (shift_id, fest_id, staff_user_id, expected_start, expected_end, check_in_at, check_out_at, status, recorded_by, notes)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
				RETURNING id, version, updated_at
			`, shiftID, festID, staffID, startsAt, endsAt, nextIn, nextOut, nextStatus, userID, nextNotes).Scan(&attID, &outVer, &updatedAt)
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				return errDupIn
			}
			if err != nil {
				return err
			}
		} else {
			attID = curID
			if err := tx.QueryRow(r.Context(), `
				UPDATE staff_shift_attendance
				SET check_in_at = $2, check_out_at = $3, status = $4, recorded_by = $5, notes = $6,
				    version = version + 1, updated_at = NOW()
				WHERE id = $1
				RETURNING version, updated_at
			`, curID, nextIn, nextOut, nextStatus, userID, nextNotes).Scan(&outVer, &updatedAt); err != nil {
				return err
			}
		}

		if err := recordAudit(r.Context(), tx, shiftID, &attID, userID, string(actorRole), auditAction, prevSnap, map[string]any{
			"staffUserId": staffID.String(),
			"status":      nextStatus,
			"checkInAt":   nextIn,
			"checkOutAt":  nextOut,
			"notes":       nextNotes,
		}, nextNotes); err != nil {
			return err
		}

		dto = shiftAttendanceDTO{
			ID:            attID.String(),
			ShiftID:       shiftID.String(),
			StaffUserID:   staffID.String(),
			ExpectedStart: startsAt,
			ExpectedEnd:   endsAt,
			CheckInAt:     nextIn,
			CheckOutAt:    nextOut,
			Status:        nextStatus,
			RecordedBy:    userID.String(),
			Notes:         nextNotes,
			Version:       outVer,
			UpdatedAt:     updatedAt,
		}
		return nil
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "SHIFT_NOT_FOUND", "Shift not found")
		return
	}
	if errors.Is(err, errForbidden) {
		httputil.WriteProblem(w, http.StatusForbidden, "FORBIDDEN", "Not authorised to record attendance for this shift")
		return
	}
	if errors.Is(err, errStaff) {
		httputil.WriteProblem(w, 400, "INVALID_STAFF", "Invalid staff user ID")
		return
	}
	if errors.Is(err, errClosed) {
		httputil.WriteProblem(w, 409, "INACTIVE_SHIFT", "Shift is no longer scheduled")
		return
	}
	if errors.Is(err, errDupIn) {
		httputil.WriteProblem(w, http.StatusConflict, "ALREADY_CHECKED_IN", "Staff member is already checked in for this shift")
		return
	}
	if errors.Is(err, errNotIn) {
		httputil.WriteProblem(w, http.StatusConflict, "NOT_CHECKED_IN", "Cannot check out before check-in")
		return
	}
	if errors.Is(err, errDupOut) {
		httputil.WriteProblem(w, http.StatusConflict, "ALREADY_CHECKED_OUT", "Staff member is already checked out for this shift")
		return
	}
	if errors.Is(err, errBadCheckout) {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ATTENDANCE_TIME", "Invalid check-in or check-out timestamp")
		return
	}
	if errors.Is(err, errBadStatus) {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ATTENDANCE_STATUS", "Status must be PRESENT, LATE, ABSENT, or EXCUSED")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "ATTENDANCE_FAILED", "Failed to record staff attendance")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, dto)
}

func (h *Handler) listAudit(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	shiftID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httputil.WriteProblem(w, http.StatusBadRequest, "INVALID_ID", "Invalid shift ID")
		return
	}
	type auditItem struct {
		ID            string          `json:"id"`
		ShiftID       string          `json:"shiftId"`
		AttendanceID  *string         `json:"attendanceId"`
		ActorID       string          `json:"actorId"`
		ActorName     string          `json:"actorName"`
		ActorRole     string          `json:"actorRole"`
		Action        string          `json:"action"`
		PreviousValue json.RawMessage `json:"previousValue"`
		NewValue      json.RawMessage `json:"newValue"`
		Note          *string         `json:"note"`
		CreatedAt     time.Time       `json:"createdAt"`
	}
	var items []auditItem
	err = database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		rows, err := tx.Query(r.Context(), `
			SELECT a.id, a.shift_id, a.attendance_id, a.actor_id, COALESCE(u.full_name, u.email, ''),
			       a.actor_role, a.action, a.previous_value, a.new_value, a.note, a.created_at
			FROM staff_shift_audit a
			LEFT JOIN users u ON u.id = a.actor_id
			WHERE a.shift_id = $1
			ORDER BY a.created_at DESC
			LIMIT 100
		`, shiftID)
		if err != nil {
			return err
		}
		defer rows.Close()
		items = make([]auditItem, 0)
		for rows.Next() {
			var it auditItem
			var id, sid, aid uuid.UUID
			var attID *uuid.UUID
			if err := rows.Scan(&id, &sid, &attID, &aid, &it.ActorName, &it.ActorRole, &it.Action, &it.PreviousValue, &it.NewValue, &it.Note, &it.CreatedAt); err != nil {
				return err
			}
			it.ID = id.String()
			it.ShiftID = sid.String()
			it.ActorID = aid.String()
			if attID != nil {
				s := attID.String()
				it.AttendanceID = &s
			}
			items = append(items, it)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "SHIFT_AUDIT_FAILED", "Failed to load shift audit history")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"audit": items})
}

func (h *Handler) listMyAttendance(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	festSlug := r.URL.Query().Get("festSlug")
	var items []shiftAttendanceDTO
	err := database.WithUserContextTx(r.Context(), h.pool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error { //nolint:contextcheck
		festID, err := resolveFestID(r.Context(), tx, festSlug)
		if err != nil {
			return err
		}
		rows, err := tx.Query(r.Context(), `
			SELECT id, shift_id, staff_user_id, expected_start, expected_end,
			       check_in_at, check_out_at, status, recorded_by, notes, version, updated_at
			FROM staff_shift_attendance
			WHERE fest_id = $1 AND staff_user_id = $2
			ORDER BY expected_start DESC
			LIMIT 200
		`, festID, userID)
		if err != nil {
			return err
		}
		defer rows.Close()
		items = make([]shiftAttendanceDTO, 0)
		for rows.Next() {
			var a shiftAttendanceDTO
			var id, sid, suid, rby uuid.UUID
			if err := rows.Scan(&id, &sid, &suid, &a.ExpectedStart, &a.ExpectedEnd, &a.CheckInAt, &a.CheckOutAt, &a.Status, &rby, &a.Notes, &a.Version, &a.UpdatedAt); err != nil {
				return err
			}
			a.ID = id.String()
			a.ShiftID = sid.String()
			a.StaffUserID = suid.String()
			a.RecordedBy = rby.String()
			items = append(items, a)
		}
		return rows.Err()
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.WriteProblem(w, http.StatusNotFound, "FEST_NOT_FOUND", "Fest not found")
		return
	}
	if err != nil {
		httputil.WriteProblem(w, http.StatusInternalServerError, "MY_ATTENDANCE_FAILED", "Failed to load attendance history")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"attendance": items})
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var buf [20]byte
	i := len(buf)
	for n > 0 {
		i--
		buf[i] = byte('0' + n%10)
		n /= 10
	}
	return string(buf[i:])
}

func strOrEmpty(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
