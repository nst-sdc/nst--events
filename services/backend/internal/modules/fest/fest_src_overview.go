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

func (h *Handler) getSRCOverview(w http.ResponseWriter, r *http.Request) {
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

	type commandMetrics struct {
		TotalEvents         int `json:"totalEvents"`
		OngoingEvents       int `json:"ongoingEvents"`
		UpcomingEvents      int `json:"upcomingEvents"`
		CompletedEvents     int `json:"completedEvents"`
		TotalRegistrations  int `json:"totalRegistrations"`
		TotalCheckedIn      int `json:"totalCheckedIn"`
		CheckInPercentage   int `json:"checkInPercentage"`
		ActiveDepartments   int `json:"activeDepartments"`
		OpenSupportTickets  int `json:"openSupportTickets"`
		RecentTimingChanges int `json:"recentTimingChanges"`
	}
	type eventOpRow struct {
		ID                 uuid.UUID  `json:"id"`
		Title              string     `json:"title"`
		Slug               string     `json:"slug"`
		DepartmentID       *uuid.UUID `json:"departmentId"`
		DepartmentName     string     `json:"departmentName"`
		Revision           string     `json:"revision"`
		StartTime          time.Time  `json:"startTime"`
		EndTime            time.Time  `json:"endTime"`
		Status             string     `json:"status"`
		Visibility         string     `json:"visibility"`
		RegistrationCount  int        `json:"registrationCount"`
		MaxCapacity        *int       `json:"maxCapacity"`
		CheckedInCount     int        `json:"checkedInCount"`
		AttendancePercent  int        `json:"attendancePercent"`
		TimingChangedCount int        `json:"timingChangedCount"`
	}
	type deptRow struct {
		ID                 uuid.UUID `json:"id"`
		Name               string    `json:"name"`
		HeadNames          []string  `json:"headNames"`
		SubheadCount       int       `json:"subheadCount"`
		VolunteerCount     int       `json:"volunteerCount"`
		EventCount         int       `json:"eventCount"`
		RegistrationTotal  int       `json:"registrationTotal"`
		CheckedInTotal     int       `json:"checkedInTotal"`
		OpenSupportTickets int       `json:"openSupportTickets"`
		UpcomingEvents     int       `json:"upcomingEvents"`
	}
	type paymentSummary struct {
		PaidCount       int   `json:"paidCount"`
		PendingCount    int   `json:"pendingCount"`
		FailedCount     int   `json:"failedCount"`
		RefundedCount   int   `json:"refundedCount"`
		RefundPendCount int   `json:"refundPendingCount"`
		CollectedPaise  int64 `json:"collectedPaise"`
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
		festID     uuid.UUID
		festName   string
		metrics    commandMetrics
		events     = make([]eventOpRow, 0, 32)
		depts      = make([]deptRow, 0, 16)
		paySummary paymentSummary
		attention  = make([]attentionItem, 0, 16)
		caps       map[string]bool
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
		if !festauthz.Allow(subj, festauthz.CapFestOps, festauthz.Target{FestID: festID}) {
			return httputil.Forbidden("SRC_2YR or SRC_1YR role required for SRC Command Centre")
		}
		caps = festauthz.CapabilitySnapshot(subj, festID)

		now := time.Now().UTC()

		// 1. Single-pass event operations aggregation (no N+1, zero participant PII).
		eRows, eErr := tx.Query(ctx, `
			SELECT e.id,
			       e.title,
			       COALESCE(e.slug, ''),
			       e.department_id,
			       COALESCE(d.name, 'Unassigned'),
			       public.tekron_schedule_revision(e.start_time,e.end_time,e.registration_start_time,e.registration_end_time),e.start_time,
			       e.end_time,
			       COALESCE(e.fest_visibility::text, 'HIDDEN'),
			       e.max_capacity,
			       public.tekron_event_active_seat_count(e.id),
			       public.tekron_event_checked_in_count(e.id),
			       (SELECT COUNT(*)::int FROM audit_logs al
			         WHERE al.entity_id = e.id AND al.action = 'EVENT_TIMINGS_CHANGED')
			FROM events e
			LEFT JOIN departments d ON d.id = e.department_id
			WHERE e.fest_id = $1 AND e.deleted_at IS NULL
			ORDER BY e.start_time ASC
		`, festID)
		if eErr != nil {
			return eErr
		}
		for eRows.Next() {
			var ev eventOpRow
			if sErr := eRows.Scan(
				&ev.ID, &ev.Title, &ev.Slug, &ev.DepartmentID, &ev.DepartmentName,
				&ev.Revision, &ev.StartTime, &ev.EndTime, &ev.Visibility, &ev.MaxCapacity,
				&ev.RegistrationCount, &ev.CheckedInCount, &ev.TimingChangedCount,
			); sErr != nil {
				eRows.Close()
				return sErr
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
			metrics.RecentTimingChanges += ev.TimingChangedCount
			events = append(events, ev)

			if ev.TimingChangedCount > 0 {
				evID := ev.ID
				attention = append(attention, attentionItem{
					Kind:       "TIMING_CHANGE",
					Title:      ev.Title,
					Detail:     "Event timings were updated",
					TargetHref: "/tekron/" + ev.Slug,
					EntityID:   &evID,
					Timestamp:  ev.StartTime,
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

		// 2. Department aggregation (zero participant PII).
		dRows, dErr := tx.Query(ctx, `
			SELECT d.id,
			       d.name,
			       COALESCE(ARRAY(
			         SELECT COALESCE(u.full_name, fm.email)
			         FROM fest_members fm
			         LEFT JOIN users u ON u.id = fm.user_id
			         WHERE fm.department_id = d.id AND fm.fest_id = $1 AND fm.active = true AND fm.fest_role = 'HEAD'
			       ), ARRAY[]::text[]),
			       (SELECT COUNT(*)::int FROM fest_members fm
			         WHERE fm.department_id = d.id AND fm.fest_id = $1 AND fm.active = true AND fm.fest_role = 'SUBHEAD'),
			       (SELECT COUNT(*)::int FROM fest_members fm
			         WHERE fm.department_id = d.id AND fm.fest_id = $1 AND fm.active = true AND fm.fest_role = 'VOLUNTEER'),
			       (SELECT COUNT(*)::int FROM events e
			         WHERE e.department_id = d.id AND e.fest_id = $1 AND e.deleted_at IS NULL),
			       COALESCE((SELECT SUM(public.tekron_event_active_seat_count(e.id))::int FROM events e
			         WHERE e.department_id = d.id AND e.fest_id = $1 AND e.deleted_at IS NULL), 0),
			       COALESCE((SELECT SUM(public.tekron_event_checked_in_count(e.id))::int FROM events e
			         WHERE e.department_id = d.id AND e.fest_id = $1 AND e.deleted_at IS NULL), 0),
			       (SELECT COUNT(*)::int FROM support_tickets st
			         JOIN events e ON e.id = st.event_id
			         WHERE e.department_id = d.id AND st.fest_id = $1 AND st.status IN ('OPEN', 'IN_PROGRESS')),
			       (SELECT COUNT(*)::int FROM events e
			         WHERE e.department_id = d.id AND e.fest_id = $1 AND e.deleted_at IS NULL AND e.start_time > NOW())
			FROM departments d
			WHERE d.fest_id = $1 AND NOT d.archived
			ORDER BY d.name ASC
		`, festID)
		if dErr != nil {
			return dErr
		}
		for dRows.Next() {
			var d deptRow
			if sErr := dRows.Scan(
				&d.ID, &d.Name, &d.HeadNames, &d.SubheadCount, &d.VolunteerCount,
				&d.EventCount, &d.RegistrationTotal, &d.CheckedInTotal,
				&d.OpenSupportTickets, &d.UpcomingEvents,
			); sErr != nil {
				dRows.Close()
				return sErr
			}
			depts = append(depts, d)
			if len(d.HeadNames) == 0 && d.EventCount > 0 {
				dID := d.ID
				attention = append(attention, attentionItem{
					Kind:       "MISSING_HEAD",
					Title:      d.Name,
					Detail:     "Active events exist without an appointed HEAD",
					TargetHref: "/tekron/staff",
					EntityID:   &dID,
					Timestamp:  now,
				})
			}
		}
		dRows.Close()
		if err := dRows.Err(); err != nil {
			return err
		}
		metrics.ActiveDepartments = len(depts)

		// 3. Open support tickets count.
		if queryErr := tx.QueryRow(ctx, `
			SELECT COUNT(*)::int FROM support_tickets
			WHERE fest_id = $1 AND status IN ('OPEN', 'IN_PROGRESS')
		`, festID).Scan(&metrics.OpenSupportTickets); queryErr != nil {
			return queryErr
		}

		// 4. Read-only fest-wide payment & refund analytics (zero gateway secrets).
		if queryErr := tx.QueryRow(ctx, `
			SELECT
				COUNT(*) FILTER (WHERE p.status = 'PAID')::int,
				COUNT(*) FILTER (WHERE p.status = 'CREATED')::int,
				COUNT(*) FILTER (WHERE p.status = 'FAILED')::int,
				COUNT(*) FILTER (WHERE p.status = 'REFUNDED')::int,
				COUNT(*) FILTER (WHERE p.status = 'REFUND_PENDING')::int,
				COALESCE(SUM(p.amount_paise) FILTER (WHERE p.status = 'PAID'), 0)::bigint
			FROM payments p
			JOIN event_registrations r ON r.id = p.registration_id
			JOIN events e ON e.id = r.event_id
			WHERE e.fest_id = $1
		`, festID).Scan(
			&paySummary.PaidCount, &paySummary.PendingCount, &paySummary.FailedCount,
			&paySummary.RefundedCount, &paySummary.RefundPendCount, &paySummary.CollectedPaise,
		); queryErr != nil {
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
		"metrics":      metrics,
		"events":       events,
		"departments":  depts,
		"payments":     paySummary,
		"attention":    attention,
	})
}
