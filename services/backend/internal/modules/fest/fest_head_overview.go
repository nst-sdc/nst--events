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

func (h *Handler) getHeadOverview(w http.ResponseWriter, r *http.Request) {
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

	type headMetrics struct {
		TotalEvents        int `json:"totalEvents"`
		OngoingEvents      int `json:"ongoingEvents"`
		UpcomingEvents     int `json:"upcomingEvents"`
		CompletedEvents    int `json:"completedEvents"`
		TotalRegistrations int `json:"totalRegistrations"`
		TotalCheckedIn     int `json:"totalCheckedIn"`
		CheckInPercentage  int `json:"checkInPercentage"`
		ActiveSubheads     int `json:"activeSubheads"`
		ActiveVolunteers   int `json:"activeVolunteers"`
		GlobalOpenTickets  int `json:"globalOpenTickets"`
	}
	type deptInfo struct {
		ID   uuid.UUID `json:"id"`
		Name string    `json:"name"`
	}
	type headEventRow struct {
		ID                 uuid.UUID `json:"id"`
		Title              string    `json:"title"`
		Slug               string    `json:"slug"`
		DepartmentID       uuid.UUID `json:"departmentId"`
		DepartmentName     string    `json:"departmentName"`
		Revision           string    `json:"revision"`
		StartTime          time.Time `json:"startTime"`
		EndTime            time.Time `json:"endTime"`
		Status             string    `json:"status"`
		RegistrationCount  int       `json:"registrationCount"`
		MaxCapacity        *int      `json:"maxCapacity"`
		CheckedInCount     int       `json:"checkedInCount"`
		AttendancePercent  int       `json:"attendancePercent"`
		AssignedStaffCount int       `json:"assignedStaffCount"`
		TimingChangedCount int       `json:"timingChangedCount"`
	}
	type deptStaffRow struct {
		ID                  uuid.UUID `json:"id"`
		Email               string    `json:"email"`
		FullName            string    `json:"fullName"`
		FestRole            string    `json:"festRole"`
		DepartmentID        uuid.UUID `json:"departmentId"`
		DepartmentName      string    `json:"departmentName"`
		Active              bool      `json:"active"`
		CanManageVolunteers bool      `json:"canManageVolunteers"`
		CanCheckinDept      bool      `json:"canCheckinDept"`
		CanSwagDept         bool      `json:"canSwagDept"`
	}
	type paySummary struct {
		PaidCount      int   `json:"paidCount"`
		PendingCount   int   `json:"pendingCount"`
		FailedCount    int   `json:"failedCount"`
		CollectedPaise int64 `json:"collectedPaise"`
		GlobalRefunded int   `json:"globalRefunded"`
		GlobalRefPend  int   `json:"globalRefundPending"`
	}
	type attentionItem struct {
		Kind       string     `json:"kind"`
		Title      string     `json:"title"`
		Detail     string     `json:"detail"`
		TargetHref string     `json:"targetHref"`
		EntityID   *uuid.UUID `json:"entityId,omitempty"`
		Timestamp  time.Time  `json:"timestamp"`
	}

	var (
		festID    uuid.UUID
		festName  string
		caps      map[string]bool
		depts     = make([]deptInfo, 0, 2)
		metrics   headMetrics
		events    = make([]headEventRow, 0, 16)
		staffList = make([]deptStaffRow, 0, 32)
		payments  paySummary
		attention = make([]attentionItem, 0, 12)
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

		// Derive authorised departments strictly from server-side HEAD memberships.
		// Never trust a client-supplied departmentId query parameter.
		deptIDs := make([]string, 0, 2)
		seen := make(map[uuid.UUID]struct{}, 2)
		for _, m := range subj.Memberships {
			if m.FestID != festID || m.Role != festauthz.RoleHEAD || m.DepartmentID == nil {
				continue
			}
			if _, ok := seen[*m.DepartmentID]; !ok {
				seen[*m.DepartmentID] = struct{}{}
				deptIDs = append(deptIDs, m.DepartmentID.String())
			}
		}
		if len(deptIDs) == 0 {
			return httputil.Forbidden("HEAD role with an assigned department is required for HEAD Department Console")
		}
		caps = festauthz.CapabilitySnapshot(subj, festID)

		// Load authorised department names.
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

		now := time.Now().UTC()

		// 1. Department-scoped events only (aggregate counts via SECURITY DEFINER helpers; zero PII).
		eRows, eErr := tx.Query(ctx, `
			SELECT e.id, e.title, COALESCE(e.slug, ''), e.department_id, COALESCE(d.name, ''),
			       public.tekron_schedule_revision(e.start_time,e.end_time,e.registration_start_time,e.registration_end_time),e.start_time, e.end_time, e.max_capacity,
			       public.tekron_event_active_seat_count(e.id),
			       public.tekron_event_checked_in_count(e.id),
			       (SELECT COUNT(*)::int FROM event_staff es WHERE es.event_id = e.id AND es.active = true AND (es.expires_at IS NULL OR es.expires_at > now())),
			       (SELECT COUNT(*)::int FROM audit_logs al WHERE al.entity_id = e.id AND al.action = 'EVENT_TIMINGS_CHANGED')
			FROM events e
			JOIN departments d ON d.id = e.department_id
			WHERE e.fest_id = $1 AND e.department_id::text = ANY($2) AND e.deleted_at IS NULL
			ORDER BY e.start_time ASC
		`, festID, deptIDs)
		if eErr != nil {
			return eErr
		}
		for eRows.Next() {
			var ev headEventRow
			if err := eRows.Scan(
				&ev.ID, &ev.Title, &ev.Slug, &ev.DepartmentID, &ev.DepartmentName,
				&ev.Revision, &ev.StartTime, &ev.EndTime, &ev.MaxCapacity,
				&ev.RegistrationCount, &ev.CheckedInCount, &ev.AssignedStaffCount, &ev.TimingChangedCount,
			); err != nil {
				eRows.Close()
				return err
			}
			switch {
			case now.After(ev.EndTime):
				ev.Status = "COMPLETED"
				metrics.CompletedEvents++
			case !now.Before(ev.StartTime) && !now.After(ev.EndTime):
				ev.Status = "LIVE"
				metrics.OngoingEvents++
			default:
				ev.Status = "UPCOMING"
				metrics.UpcomingEvents++
			}
			if ev.RegistrationCount > 0 {
				ev.AttendancePercent = (ev.CheckedInCount * 100) / ev.RegistrationCount
			}
			metrics.TotalEvents++
			metrics.TotalRegistrations += ev.RegistrationCount
			metrics.TotalCheckedIn += ev.CheckedInCount
			events = append(events, ev)

			if ev.TimingChangedCount > 0 {
				eid := ev.ID
				attention = append(attention, attentionItem{
					Kind: "TIMING_CHANGE", Title: ev.Title, Detail: "Event timings were updated",
					TargetHref: "/tekron/" + ev.Slug, EntityID: &eid, Timestamp: ev.StartTime,
				})
			}
			if ev.Status != "COMPLETED" && ev.AssignedStaffCount == 0 {
				eid := ev.ID
				attention = append(attention, attentionItem{
					Kind: "UNASSIGNED_STAFF", Title: ev.Title, Detail: "No active event staff assigned",
					TargetHref: "/tekron/staff", EntityID: &eid, Timestamp: ev.StartTime,
				})
			}
		}
		eRows.Close()
		if eRows.Err() != nil {
			return eRows.Err()
		}
		if metrics.TotalRegistrations > 0 {
			metrics.CheckInPercentage = (metrics.TotalCheckedIn * 100) / metrics.TotalRegistrations
		}

		// 2. Department staff roster (HEAD, SUBHEAD, VOLUNTEER in authorised departments).
		sRows, sErr := tx.Query(ctx, `
			SELECT fm.id, fm.email, COALESCE(u.full_name, fm.email), fm.fest_role::text,
			       fm.department_id, COALESCE(d.name, ''), fm.active,
			       fm.can_manage_volunteers, fm.can_checkin_dept, fm.can_swag_dept
			FROM fest_members fm
			JOIN departments d ON d.id = fm.department_id
			LEFT JOIN users u ON u.id = fm.user_id
			WHERE fm.fest_id = $1 AND fm.department_id::text = ANY($2)
			ORDER BY fm.fest_role ASC, fm.email ASC
		`, festID, deptIDs)
		if sErr != nil {
			return sErr
		}
		for sRows.Next() {
			var sr deptStaffRow
			if err := sRows.Scan(
				&sr.ID, &sr.Email, &sr.FullName, &sr.FestRole,
				&sr.DepartmentID, &sr.DepartmentName, &sr.Active,
				&sr.CanManageVolunteers, &sr.CanCheckinDept, &sr.CanSwagDept,
			); err != nil {
				sRows.Close()
				return err
			}
			if sr.Active && sr.FestRole == "SUBHEAD" {
				metrics.ActiveSubheads++
			}
			if sr.Active && sr.FestRole == "VOLUNTEER" {
				metrics.ActiveVolunteers++
			}
			staffList = append(staffList, sr)
		}
		sRows.Close()
		if err := sRows.Err(); err != nil {
			return err
		}

		// 3. Department-scoped payment analytics (own dept only!).
		if queryErr := tx.QueryRow(ctx, `
			SELECT
				COUNT(*) FILTER (WHERE p.status = 'PAID')::int,
				COUNT(*) FILTER (WHERE p.status = 'CREATED')::int,
				COUNT(*) FILTER (WHERE p.status = 'FAILED')::int,
				COALESCE(SUM(p.amount_paise) FILTER (WHERE p.status = 'PAID'), 0)::bigint
			FROM payments p
			JOIN event_registrations r ON r.id = p.registration_id
			JOIN events e ON e.id = r.event_id
			WHERE e.fest_id = $1 AND e.department_id::text = ANY($2)
		`, festID, deptIDs).Scan(&payments.PaidCount, &payments.PendingCount, &payments.FailedCount, &payments.CollectedPaise); queryErr != nil {
			return queryErr
		}

		// 4. Explicit global read-only summaries (refund history & open support tickets).
		if queryErr := tx.QueryRow(ctx, `
			SELECT
				COUNT(*) FILTER (WHERE p.status = 'REFUNDED')::int,
				COUNT(*) FILTER (WHERE p.status = 'REFUND_PENDING')::int
			FROM payments p
			JOIN event_registrations r ON r.id = p.registration_id
			JOIN events e ON e.id = r.event_id
			WHERE e.fest_id = $1
		`, festID).Scan(&payments.GlobalRefunded, &payments.GlobalRefPend); queryErr != nil {
			return queryErr
		}

		if queryErr := tx.QueryRow(ctx, `
			SELECT COUNT(*)::int FROM support_tickets
			WHERE fest_id = $1 AND status IN ('OPEN', 'IN_PROGRESS')
		`, festID).Scan(&metrics.GlobalOpenTickets); queryErr != nil {
			return queryErr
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
		"departments":  depts,
		"metrics":      metrics,
		"events":       events,
		"staff":        staffList,
		"payments":     payments,
		"attention":    attention,
	})
}
