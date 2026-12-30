package fest

import (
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

type workspaceEvent struct {
	ID                uuid.UUID  `json:"id"`
	Title             string     `json:"title"`
	Revision          string     `json:"revision"`
	Department        string     `json:"department"`
	Venue             string     `json:"venue"`
	Start             time.Time  `json:"start"`
	End               time.Time  `json:"end"`
	Registrations     int        `json:"registrations"`
	Capacity          *int       `json:"capacity"`
	RegistrationStart *time.Time `json:"registrationStart"`
	RegistrationEnd   *time.Time `json:"registrationEnd"`
	RegistrationState string     `json:"registrationState"`
	Slug              *string    `json:"slug"`
	Absent            int        `json:"absent"`
	Checked           int        `json:"checked"`
	Scheduled         int        `json:"scheduled"`
	Present           int        `json:"present"`
	Scan              bool       `json:"scan"`
	Kit               bool       `json:"kit"`
	Undo              bool       `json:"undo"`
	Desk              bool       `json:"desk"`
	Visibility        string     `json:"visibility"`
}
type dutyCampus struct {
	ID      uuid.UUID  `json:"id"`
	Edition uuid.UUID  `json:"editionId"`
	Name    string     `json:"displayName"`
	Phase   string     `json:"currentPhase"`
	Ends    *time.Time `json:"phaseEndsAt"`
	Timer   bool       `json:"timer"`
	Meals   bool       `json:"meals"`
	Mentor  bool       `json:"mentor"`
}
type workspace struct {
	Campuses  []dutyCampus     `json:"campuses"`
	ID        uuid.UUID        `json:"id"`
	User      uuid.UUID        `json:"userId"`
	Roles     []string         `json:"roles"`
	Caps      map[string]bool  `json:"caps"`
	Events    []workspaceEvent `json:"events"`
	Unread    int              `json:"unread"`
	Tasks     int              `json:"tasks"`
	Incidents int              `json:"incidents"`
	Requests  int              `json:"requests"`
	Tickets   int              `json:"tickets"`
	Starts    time.Time        `json:"starts"`
	Ends      time.Time        `json:"ends"`
}

func (h *Handler) workspace(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	data := workspace{User: uid, Roles: make([]string, 0, 3), Events: make([]workspaceEvent, 0, 24)}
	err = database.WithUserContextReadOnlyTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if err := tx.QueryRow(ctx, "SELECT id,starts_at,ends_at FROM fests WHERE slug='tekron'").Scan(&data.ID, &data.Starts, &data.Ends); err != nil {
			return err
		}
		sub, err := festauthz.LoadSubject(ctx, tx, uid)
		if err != nil {
			return err
		}
		for _, m := range sub.Memberships {
			if m.FestID == data.ID {
				data.Roles = append(data.Roles, string(m.Role))
			}
		}
		if len(data.Roles) == 0 {
			return httputil.Forbidden("Active staff membership required")
		}
		data.Caps = festauthz.CapabilitySnapshot(sub, data.ID)
		data.Campuses = make([]dutyCampus, 0, 4)
		if data.Caps[string(festauthz.CapHackathonControlTimer)] || data.Caps[string(festauthz.CapHackathonManageMeals)] || data.Caps[string(festauthz.CapHackathonMentorQueue)] {
			campuses, err := tx.Query(ctx, `SELECT c.id,c.edition_id,h.name||' · '||c.display_name,c.current_phase,c.phase_ends_at,e.department_id
 FROM hackathon_campuses c JOIN hackathon_editions h ON h.id=c.edition_id JOIN events e ON e.id=c.event_id
 WHERE h.fest_id=$1 AND e.fest_id=$1 AND h.status='ACTIVE' AND e.deleted_at IS NULL ORDER BY h.name,c.display_name,c.id`, data.ID)
			if err != nil {
				return err
			}
			defer campuses.Close()
			for campuses.Next() {
				var c dutyCampus
				var dept *uuid.UUID
				if err := campuses.Scan(&c.ID, &c.Edition, &c.Name, &c.Phase, &c.Ends, &dept); err != nil {
					return err
				}
				target := festauthz.Target{FestID: data.ID, DepartmentID: dept}
				c.Timer = festauthz.Allow(sub, festauthz.CapHackathonControlTimer, target)
				c.Meals = festauthz.Allow(sub, festauthz.CapHackathonManageMeals, target)
				c.Mentor = festauthz.Allow(sub, festauthz.CapHackathonMentorQueue, target)
				if c.Timer || c.Meals || c.Mentor {
					data.Campuses = append(data.Campuses, c)
				}
			}
			if err := campuses.Err(); err != nil {
				return err
			}
		}
		err = tx.QueryRow(ctx, `SELECT
 (SELECT count(*) FROM notifications WHERE user_id=$2 AND read_at IS NULL),
 (SELECT count(*) FROM staff_tasks WHERE fest_id=$1 AND assigned_to=$2 AND status NOT IN ('COMPLETED','CANCELLED')),
 (SELECT count(*) FROM staff_incidents WHERE fest_id=$1 AND resolved_at IS NULL AND severity='CRITICAL' AND status NOT IN ('RESOLVED','CLOSED','CANCELLED')),
 (SELECT count(*) FROM staff_operations WHERE fest_id=$1 AND state='OPEN' AND kind IN ('HELP','BREAK','REPLACEMENT','APPROVAL')),
 (SELECT count(*) FROM support_tickets WHERE fest_id=$1 AND $3::boolean AND status IN ('OPEN','IN_PROGRESS'))`, data.ID, uid, data.Caps["support.manage"]).Scan(&data.Unread, &data.Tasks, &data.Incidents, &data.Requests, &data.Tickets)
		if err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `WITH coverage AS (
 SELECT s.event_id,count(distinct s.assigned_to) planned,
 count(distinct s.assigned_to) FILTER (WHERE a.check_in_at IS NOT NULL AND a.check_out_at IS NULL AND a.status IN ('PRESENT','LATE')) present,count(distinct s.assigned_to) FILTER(WHERE a.status='ABSENT') absent
 FROM staff_shifts s LEFT JOIN staff_shift_attendance a ON a.shift_id=s.id AND a.staff_user_id=s.assigned_to
 WHERE s.fest_id=$1 AND s.status='SCHEDULED' AND EXISTS(SELECT FROM fest_members fm WHERE fm.fest_id=s.fest_id AND fm.user_id=s.assigned_to AND fm.active)
 GROUP BY s.event_id)
 SELECT e.id,e.title,public.tekron_schedule_revision(e.start_time,e.end_time,e.registration_start_time,e.registration_end_time),coalesce(d.name,'General'),coalesce(e.location_name,''),e.start_time,e.end_time,
 e.registration_count,e.max_capacity,e.registration_start_time,e.registration_end_time,e.registration_state::text,e.slug,coalesce(c.absent,0),CASE WHEN public.tekron_desk_manager(e.id) THEN public.tekron_event_checked_in_count(e.id) ELSE 0 END,
 coalesce(c.planned,0),coalesce(c.present,0),
 coalesce(a.can_checkin,false) AND public.tekron_gate_allowed(e.id,'scan'),
 public.tekron_gate_allowed(e.id,'swag'),public.tekron_gate_allowed(e.id,'undo'),public.tekron_desk_manager(e.id),coalesce(e.fest_visibility::text,'HIDDEN')
 FROM events e LEFT JOIN departments d ON d.id=e.department_id LEFT JOIN coverage c ON c.event_id=e.id
 LEFT JOIN event_staff a ON a.event_id=e.id AND a.user_id=$2 AND a.active AND (a.expires_at IS NULL OR a.expires_at>now())
 WHERE e.fest_id=$1 AND e.deleted_at IS NULL AND (a.id IS NOT NULL OR public.tekron_desk_manager(e.id)
 OR EXISTS(SELECT FROM fest_members m WHERE m.fest_id=e.fest_id AND m.department_id=e.department_id AND m.user_id=$2 AND m.active AND m.fest_role='SUBHEAD'))
 ORDER BY e.start_time,e.id`, data.ID, uid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var e workspaceEvent
			if err := rows.Scan(&e.ID, &e.Title, &e.Revision, &e.Department, &e.Venue, &e.Start, &e.End, &e.Registrations, &e.Capacity, &e.RegistrationStart, &e.RegistrationEnd, &e.RegistrationState, &e.Slug, &e.Absent, &e.Checked, &e.Scheduled, &e.Present, &e.Scan, &e.Kit, &e.Undo, &e.Desk, &e.Visibility); err != nil {
				return err
			}
			e.Scan = e.Scan && festauthz.AllowTekronScan(sub, festauthz.Target{FestID: data.ID, EventID: e.ID})
			data.Events = append(data.Events, e)
		}
		data.Caps["checkin.assigned"] = false
		data.Caps[string(festauthz.CapCheckIn)] = false
		data.Caps[string(festauthz.CapManageSwag)] = false
		for _, e := range data.Events {
			if e.Scan {
				data.Caps["checkin.assigned"] = true
				data.Caps[string(festauthz.CapCheckIn)] = true
			}
			if e.Kit {
				data.Caps[string(festauthz.CapManageSwag)] = true
			}
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httputil.WriteJSON(w, http.StatusOK, data)
}

type searchHit struct {
	ID    uuid.UUID `json:"id"`
	Kind  string    `json:"kind"`
	Title string    `json:"title"`
}

func (h *Handler) searchStaff(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	term := strings.TrimSpace(r.URL.Query().Get("q"))
	if len(term) < 2 || len(term) > 100 {
		httputil.HandleError(w, httputil.BadRequest("Enter 2–100 characters"))
		return
	}
	ctx := r.Context()
	hits := make([]searchHit, 0, 25)
	err = database.WithUserContextReadOnlyTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		fest, err := q.GetFestBySlug(ctx, "tekron")
		if err != nil {
			return err
		}
		sub, err := festauthz.LoadSubject(ctx, tx, uid)
		if err != nil {
			return err
		}
		core := false
		for _, m := range sub.Memberships {
			if m.FestID == fest.ID && festauthz.RoleRank(m.Role) > 0 {
				core = true
				break
			}
		}
		if !core {
			return httputil.Forbidden("Operational staff only")
		}
		caps := festauthz.CapabilitySnapshot(sub, fest.ID)
		rows, err := tx.Query(ctx, `SELECT id,kind,title FROM (
 SELECT id,'tasks' kind,title FROM staff_tasks WHERE fest_id=$1
 UNION ALL SELECT id,'shifts',title FROM staff_shifts WHERE fest_id=$1
 UNION ALL SELECT id,'incidents',title FROM staff_incidents WHERE fest_id=$1
 UNION ALL SELECT id,'operations',title FROM staff_operations WHERE fest_id=$1
 UNION ALL SELECT id,'support',subject FROM support_tickets WHERE fest_id=$1 AND $3::boolean
 UNION ALL SELECT m.id,'roster',coalesce(u.full_name,m.email) FROM fest_members m LEFT JOIN users u ON m.user_id=u.id
 WHERE m.fest_id=$1 AND m.active AND ($4::boolean OR (m.fest_role IN ('HEAD','SUBHEAD','VOLUNTEER') AND EXISTS(
 SELECT FROM fest_members a WHERE a.fest_id=$1 AND a.active AND a.user_id=$5 AND a.department_id=m.department_id AND a.fest_role IN ('HEAD','SUBHEAD'))))
 ) hits WHERE strpos(lower(title),lower($2))>0 ORDER BY lower(title),id LIMIT 25`, fest.ID, term, caps["support.manage"], caps["fest.ops"], uid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var item searchHit
			if err := rows.Scan(&item.ID, &item.Kind, &item.Title); err != nil {
				return err
			}
			hits = append(hits, item)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httputil.WriteJSON(w, http.StatusOK, hits)
}
