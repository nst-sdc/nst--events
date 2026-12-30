package fest

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

func (h *Handler) getVolunteerOverview(w http.ResponseWriter, r *http.Request) {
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

	type assignmentRow struct {
		EventID        uuid.UUID  `json:"eventId"`
		Title          string     `json:"title"`
		Slug           string     `json:"slug"`
		Description    *string    `json:"description"`
		DepartmentID   *uuid.UUID `json:"departmentId"`
		DepartmentName string     `json:"departmentName"`
		Venue          *string    `json:"venue"`
		StartTime      time.Time  `json:"startTime"`
		EndTime        time.Time  `json:"endTime"`
		Status         string     `json:"status"`
		CanCheckin     bool       `json:"canCheckin"`
		CanSwag        bool       `json:"canSwag"`
		SupervisorName *string    `json:"supervisorName"`
	}

	var (
		festID         uuid.UUID
		festName       string
		volunteerName  string
		assignments    = make([]assignmentRow, 0, 8)
		hasAnyCheckin  bool
		hasAnySwag     bool
		nextAssignment *assignmentRow
	)

	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, festSlug)
		if errors.Is(fErr, pgx.ErrNoRows) {
			return httputil.NotFound("Fest not found")
		}
		if fErr != nil {
			return fErr
		}
		festID = f.ID
		festName = f.Name

		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}

		// Strictly VOLUNTEER only (SRC/HEAD/SUBHEAD use their own workspaces).
		isVolunteer := false
		hasHigherRole := false
		for _, m := range subj.Memberships {
			if m.FestID != festID {
				continue
			}
			switch m.Role {
			case festauthz.RoleVOLUNTEER:
				isVolunteer = true
			case festauthz.RoleSRC2YR, festauthz.RoleSRC1YR, festauthz.RoleHEAD, festauthz.RoleSUBHEAD:
				hasHigherRole = true
			}
		}
		if !isVolunteer || hasHigherRole {
			return httputil.Forbidden("VOLUNTEER role required for Volunteer Workspace")
		}

		if queryErr := tx.QueryRow(ctx, `SELECT COALESCE(full_name, email) FROM users WHERE id = $1`, uid).Scan(&volunteerName); queryErr != nil {
			return queryErr
		}

		now := time.Now().UTC()

		// Return ONLY active event_staff assignments for the authenticated volunteer.
		rows, qErr := tx.Query(ctx, `
			SELECT e.id, e.title, COALESCE(e.slug, ''), e.description,
			       e.department_id, COALESCE(d.name, 'General'), e.location_name,
			       e.start_time, e.end_time, COALESCE(e.state::text, 'PUBLISHED'),
			       es.can_checkin, es.can_swag,
			       (SELECT COALESCE(u.full_name, fm.email)
			          FROM fest_members fm
			          LEFT JOIN users u ON u.id = fm.user_id
			         WHERE fm.fest_id = e.fest_id
			           AND fm.department_id = e.department_id
			           AND fm.fest_role = 'HEAD'
			           AND fm.active = true
			         LIMIT 1)
			FROM event_staff es
			JOIN events e ON e.id = es.event_id
			LEFT JOIN departments d ON d.id = e.department_id
			WHERE es.user_id = $1
			  AND es.active = true AND (es.expires_at IS NULL OR es.expires_at > now())
			  AND e.fest_id = $2
			  AND e.deleted_at IS NULL
			ORDER BY e.start_time ASC
		`, uid, festID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()

		for rows.Next() {
			var a assignmentRow
			var evState string
			if sErr := rows.Scan(
				&a.EventID, &a.Title, &a.Slug, &a.Description,
				&a.DepartmentID, &a.DepartmentName, &a.Venue,
				&a.StartTime, &a.EndTime, &evState,
				&a.CanCheckin, &a.CanSwag, &a.SupervisorName,
			); sErr != nil {
				return sErr
			}
			switch {
			case evState == "CANCELLED":
				a.Status = "CANCELLED"
			case now.After(a.EndTime):
				a.Status = "COMPLETED"
			case !now.Before(a.StartTime) && !now.After(a.EndTime):
				a.Status = "LIVE"
			default:
				a.Status = "UPCOMING"
			}
			if a.CanCheckin && a.Status != "CANCELLED" {
				hasAnyCheckin = true
			}
			if a.CanSwag && a.Status != "CANCELLED" {
				hasAnySwag = true
			}
			assignments = append(assignments, a)
			if nextAssignment == nil && (a.Status == "LIVE" || a.Status == "UPCOMING") {
				copyA := a
				nextAssignment = &copyA
			}
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"festId":        festID,
		"festName":      festName,
		"volunteerName": volunteerName,
		"refreshedAt":   time.Now().UTC().Format(time.RFC3339),
		"capabilities": map[string]bool{
			"checkin.perform": hasAnyCheckin,
			"swag.manage":     hasAnySwag,
		},
		"nextAssignment": nextAssignment,
		"assignments":    assignments,
	})
}
