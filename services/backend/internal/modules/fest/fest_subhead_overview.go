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

func (h *Handler) getSubheadOverview(w http.ResponseWriter, r *http.Request) {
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

	type delegations struct {
		CanManageVolunteers bool `json:"canManageVolunteers"`
		CanCheckinDept      bool `json:"canCheckinDept"`
		CanSwagDept         bool `json:"canSwagDept"`
		HasEventCheckin     bool `json:"hasEventCheckin"`
		HasEventSwag        bool `json:"hasEventSwag"`
	}
	type subheadMetrics struct {
		AssignedEvents     int `json:"assignedEvents"`
		OngoingEvents      int `json:"ongoingEvents"`
		UpcomingEvents     int `json:"upcomingEvents"`
		TotalRegistrations int `json:"totalRegistrations"`
		ActiveVolunteers   int `json:"activeVolunteers"`
		GlobalOpenTickets  int `json:"globalOpenTickets"`
		GlobalRefunded     int `json:"globalRefunded"`
		GlobalRefPending   int `json:"globalRefundPending"`
	}
	type subheadEventRow struct {
		ID                 uuid.UUID  `json:"id"`
		Title              string     `json:"title"`
		Slug               string     `json:"slug"`
		DepartmentID       *uuid.UUID `json:"departmentId"`
		DepartmentName     string     `json:"departmentName"`
		StartTime          time.Time  `json:"startTime"`
		EndTime            time.Time  `json:"endTime"`
		Status             string     `json:"status"`
		RegistrationCount  int        `json:"registrationCount"`
		AssignedStaffCount int        `json:"assignedStaffCount"`
		CanCheckin         bool       `json:"canCheckin"`
		CanSwag            bool       `json:"canSwag"`
		TimingChangedCount int        `json:"timingChangedCount"`
	}
	type deptInfo struct {
		ID   uuid.UUID `json:"id"`
		Name string    `json:"name"`
	}

	var (
		festID   uuid.UUID
		festName string
		caps     map[string]bool
		del      delegations
		depts    = make([]deptInfo, 0, 2)
		metrics  subheadMetrics
		events   = make([]subheadEventRow, 0, 16)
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

		// Strictly SUBHEAD only (SRC/HEAD use their own consoles; VOLUNTEER forbidden).
		deptIDs := make([]string, 0, 2)
		volunteerDepts := make([]string, 0, len(subj.Memberships))
		seenDept := make(map[uuid.UUID]struct{}, 2)
		isSubhead := false
		for _, m := range subj.Memberships {
			if m.FestID != festID || m.Role != festauthz.RoleSUBHEAD {
				continue
			}
			isSubhead = true
			if m.CanManageVolunteers {
				del.CanManageVolunteers = true
				if m.DepartmentID != nil {
					volunteerDepts = append(volunteerDepts, m.DepartmentID.String())
				}
			}
			if m.CanCheckinDept {
				del.CanCheckinDept = true
			}
			if m.CanSwagDept {
				del.CanSwagDept = true
			}
			if m.DepartmentID != nil {
				if _, ok := seenDept[*m.DepartmentID]; !ok {
					seenDept[*m.DepartmentID] = struct{}{}
					deptIDs = append(deptIDs, m.DepartmentID.String())
				}
			}
		}
		if !isSubhead {
			return httputil.Forbidden("SUBHEAD role required for SUBHEAD Operations Workbench")
		}

		assignedEvIDs := make([]string, 0, len(subj.Assignments))
		for _, a := range subj.Assignments {
			if a.FestID != festID {
				continue
			}
			assignedEvIDs = append(assignedEvIDs, a.EventID.String())
			if a.CanCheckIn {
				del.HasEventCheckin = true
			}
			if a.CanSwag {
				del.HasEventSwag = true
			}
		}

		caps = festauthz.CapabilitySnapshot(subj, festID)

		if len(deptIDs) > 0 {
			dRows, dErr := tx.Query(ctx, `SELECT id, name FROM departments WHERE fest_id = $1 AND id::text = ANY($2) ORDER BY name ASC`, festID, deptIDs)
			if dErr != nil {
				return dErr
			}
			for dRows.Next() {
				var d deptInfo
				if err := dRows.Scan(&d.ID, &d.Name); err != nil {
					dRows.Close()
					return err
				}
				depts = append(depts, d)
			}
			dRows.Close()
			if err := dRows.Err(); err != nil {
				return err
			}
		}

		now := time.Now().UTC()

		// Events within authorised department or explicit event_staff assignments only.
		if len(deptIDs) > 0 || len(assignedEvIDs) > 0 {
			eRows, eErr := tx.Query(ctx, `
				SELECT e.id, e.title, COALESCE(e.slug, ''), e.department_id, COALESCE(d.name, ''),
				       e.start_time, e.end_time,
				       public.tekron_event_active_seat_count(e.id),
				       (SELECT COUNT(*)::int FROM event_staff es WHERE es.event_id = e.id AND es.active = true AND (es.expires_at IS NULL OR es.expires_at > now())),
				       (SELECT COUNT(*)::int FROM audit_logs al WHERE al.entity_id = e.id AND al.action = 'EVENT_TIMINGS_CHANGED')
				FROM events e
				LEFT JOIN departments d ON d.id = e.department_id
				WHERE e.fest_id = $1
				  AND e.deleted_at IS NULL
				  AND (
				    (CARDINALITY($2::text[]) > 0 AND e.department_id::text = ANY($2))
				    OR (CARDINALITY($3::text[]) > 0 AND e.id::text = ANY($3))
				  )
				ORDER BY e.start_time ASC
			`, festID, deptIDs, assignedEvIDs)
			if eErr != nil {
				return eErr
			}
			for eRows.Next() {
				var ev subheadEventRow
				if err := eRows.Scan(
					&ev.ID, &ev.Title, &ev.Slug, &ev.DepartmentID, &ev.DepartmentName,
					&ev.StartTime, &ev.EndTime, &ev.RegistrationCount, &ev.AssignedStaffCount, &ev.TimingChangedCount,
				); err != nil {
					eRows.Close()
					return err
				}
				switch {
				case now.After(ev.EndTime):
					ev.Status = "COMPLETED"
				case !now.Before(ev.StartTime) && !now.After(ev.EndTime):
					ev.Status = "LIVE"
					metrics.OngoingEvents++
				default:
					ev.Status = "UPCOMING"
					metrics.UpcomingEvents++
				}
				target := festauthz.Target{FestID: festID, DepartmentID: ev.DepartmentID, EventID: ev.ID}
				ev.CanCheckin = festauthz.Allow(subj, festauthz.CapCheckIn, target)
				ev.CanSwag = festauthz.Allow(subj, festauthz.CapManageSwag, target)
				metrics.AssignedEvents++
				metrics.TotalRegistrations += ev.RegistrationCount
				events = append(events, ev)
			}
			eRows.Close()
			if eRows.Err() != nil {
				return eRows.Err()
			}
		}

		// Active volunteer count shown ONLY when can_manage_volunteers is explicitly delegated.
		if len(volunteerDepts) > 0 {
			if err := tx.QueryRow(ctx, `
				SELECT COUNT(*)::int FROM fest_members
				WHERE fest_id = $1 AND department_id::text = ANY($2) AND fest_role = 'VOLUNTEER' AND active = true
			`, festID, volunteerDepts).Scan(&metrics.ActiveVolunteers); err != nil {
				return err
			}
		}

		// Explicit global read-only summaries (NO payment status or totals!).
		if err := tx.QueryRow(ctx, `
			SELECT COUNT(*)::int FROM support_tickets
			WHERE fest_id = $1 AND status IN ('OPEN', 'IN_PROGRESS')
		`, festID).Scan(&metrics.GlobalOpenTickets); err != nil {
			return err
		}

		if err := tx.QueryRow(ctx, `
			SELECT
				COUNT(*) FILTER (WHERE p.status = 'REFUNDED')::int,
				COUNT(*) FILTER (WHERE p.status = 'REFUND_PENDING')::int
			FROM payments p
			JOIN event_registrations r ON r.id = p.registration_id
			JOIN events e ON e.id = r.event_id
			WHERE e.fest_id = $1
		`, festID).Scan(&metrics.GlobalRefunded, &metrics.GlobalRefPending); err != nil {
			return err
		}

		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"festId":       festID,
		"festName":     festName,
		"festSlug":     festSlug,
		"refreshedAt":  time.Now().UTC().Format(time.RFC3339),
		"capabilities": caps,
		"delegations":  del,
		"departments":  depts,
		"metrics":      metrics,
		"events":       events,
	})
}
