package fest

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

type rosterChange struct {
	FestID     uuid.UUID  `json:"festId"`
	Action     string     `json:"action"`
	Revision   string     `json:"revision"`
	Role       string     `json:"festRole"`
	Department *uuid.UUID `json:"departmentId"`
	Reason     string     `json:"reason"`
}

func (change rosterChange) valid() bool {
	if change.FestID == uuid.Nil || change.Revision == "" || len(strings.TrimSpace(change.Reason)) < 3 || len(change.Reason) > 500 {
		return false
	}
	switch change.Action {
	case "REPLACE":
		return change.Role != ""
	case "REMOVE", "REVOKE_ALL":
		return change.Role == "" && change.Department == nil
	default:
		return false
	}
}

func lockRoster(ctx context.Context, tx pgx.Tx, fest uuid.UUID) error {
	// Membership changes are infrequent. One shared lock also serializes the last-SRC check.
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text, 7941))", fest.String()); err != nil {
		return fmt.Errorf("lock festival roster: %w", err)
	}
	return nil
}

func (h *Handler) changeRoster(w http.ResponseWriter, r *http.Request) {
	actor, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	id, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var change rosterChange
	if err = httputil.DecodeJSON(r, &change); err != nil {
		httputil.HandleError(w, err)
		return
	}
	if !change.valid() {
		httputil.HandleError(w, httputil.BadRequest("Provide festival, current revision, action and a reason (3–500 characters)"))
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, actor, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if err := lockRoster(ctx, tx, change.FestID); err != nil {
			return err
		}
		subject, err := festauthz.LoadSubject(ctx, tx, actor)
		if err != nil {
			return err
		}
		var before, revision string
		var dept, user *uuid.UUID
		err = tx.QueryRow(ctx, `SELECT fest_role::text,department_id,user_id,xmin::text FROM fest_members
 WHERE id=$1 AND fest_id=$2 AND active FOR UPDATE`, id, change.FestID).Scan(&before, &dept, &user, &revision)
		if errors.Is(err, pgx.ErrNoRows) {
			return httputil.NotFound("Active membership unavailable")
		}
		if err != nil {
			return err
		}
		old, valid := festauthz.NormalizeRole(before)
		canManage := func(role festauthz.Role, d *uuid.UUID) bool {
			return festauthz.CanAppointRole(subject, role, festauthz.Target{FestID: change.FestID, DepartmentID: d})
		}
		if !valid || !canManage(old, dept) {
			return httputil.Forbidden("Cannot change this role")
		}
		if revision != change.Revision {
			return httputil.Conflict("STALE_ROLE", "Membership changed. Reload and review access.")
		}
		all := change.Action == "REVOKE_ALL"
		if all && (user == nil || !canManage(festauthz.RoleSRC2YR, nil)) {
			return httputil.Forbidden("A senior SRC and a linked account are required")
		}
		if all || old == festauthz.RoleSRC2YR {
			var remaining bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM fest_members WHERE fest_id=$1 AND active AND fest_role='SRC_2YR' AND user_id IS NOT NULL AND id<>$2 AND (NOT $3 OR user_id IS DISTINCT FROM $4::uuid))`, change.FestID, id, all, user).Scan(&remaining); err != nil {
				return err
			}
			if !remaining {
				return httputil.Conflict("LAST_SRC", "Cannot remove the final senior SRC")
			}
		}
		var tag pgconn.CommandTag
		if change.Action == "REPLACE" {
			next, valid := festauthz.NormalizeRole(change.Role)
			if !valid || !canManage(next, change.Department) {
				return httputil.Forbidden("Cannot appoint this role")
			}
			if change.Department == nil && (next == festauthz.RoleHEAD || next == festauthz.RoleSUBHEAD) {
				return httputil.BadRequest("Department required")
			}
			if change.Department != nil {
				var validDept bool
				if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM departments WHERE id=$1 AND fest_id=$2 AND NOT archived)", change.Department, change.FestID).Scan(&validDept); err != nil {
					return err
				}
				if !validDept {
					return httputil.BadRequest("Department outside this festival")
				}
			}
			tag, err = tx.Exec(ctx, `UPDATE fest_members m SET fest_role=$2,department_id=$3,updated_at=clock_timestamp(),
 can_checkin_dept=false,can_swag_dept=false,can_manage_volunteers=false
 WHERE m.id=$1 AND (m.fest_role IS DISTINCT FROM $2 OR m.department_id IS DISTINCT FROM $3)
 AND NOT EXISTS(SELECT FROM fest_members x WHERE x.id<>m.id AND x.fest_id=m.fest_id AND x.email=m.email AND x.fest_role=$2 AND x.department_id IS NOT DISTINCT FROM $3)`, id, string(next), change.Department)
		} else {
			tag, err = tx.Exec(ctx, `UPDATE fest_members SET active=false,updated_at=clock_timestamp()
 WHERE fest_id=$1 AND active AND (id=$2 OR ($3 AND user_id=$4))`, change.FestID, id, all, user)
		}
		if err != nil {
			return fmt.Errorf("apply roster change: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return httputil.Conflict("DUPLICATE_ROLE", "Role already exists. Review the roster before retrying.")
		}
		// tekron_membership_revoked revokes event assignments when the final membership ends.
		_, err = tx.Exec(ctx, `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,previous_state,new_state)
 VALUES($1,$2,'FEST_MEMBER',$3,jsonb_build_object('role',$4::text,'departmentId',$5::uuid),jsonb_build_object('festId',$6::uuid,'role',$7::text,'departmentId',$8::uuid,'reason',$9::text,'affected',$10::bigint))`, actor, "STAFF_"+change.Action, id, before, dept, change.FestID, change.Role, change.Department, change.Reason, tag.RowsAffected())
		return err
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type grantPreview struct {
	EventID uuid.UUID  `json:"eventId"`
	Title   string     `json:"title"`
	Scan    bool       `json:"scan"`
	Kit     bool       `json:"kit"`
	Expires *time.Time `json:"expires"`
}
type roleImpact struct {
	Grants     []grantPreview `json:"grants"`
	Tasks      int            `json:"tasks"`
	Shifts     int            `json:"shifts"`
	OtherRoles bool           `json:"otherRoles"`
	Revision   string         `json:"revision"`
}

func (h *Handler) previewRoster(w http.ResponseWriter, r *http.Request) {
	actor, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	id, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	result := roleImpact{Grants: make([]grantPreview, 0, 4)}
	err = database.WithUserContextReadOnlyTx(ctx, h.pool, actor, func(tx pgx.Tx, _ *sqlc.Queries) error {
		subject, err := festauthz.LoadSubject(ctx, tx, actor)
		if err != nil {
			return err
		}
		var role string
		var fest uuid.UUID
		var user, dept *uuid.UUID
		err = tx.QueryRow(ctx, `SELECT m.fest_id,m.user_id,m.department_id,m.fest_role::text,m.xmin::text FROM fest_members m JOIN fests f ON f.id=m.fest_id WHERE m.id=$1 AND m.active AND f.slug='tekron'`, id).Scan(&fest, &user, &dept, &role, &result.Revision)
		if errors.Is(err, pgx.ErrNoRows) {
			return httputil.NotFound("Active membership unavailable")
		}
		if err != nil {
			return err
		}
		target, valid := festauthz.NormalizeRole(role)
		if !valid || !festauthz.CanAppointRole(subject, target, festauthz.Target{FestID: fest, DepartmentID: dept}) {
			return httputil.Forbidden("Cannot review this membership")
		}
		if user == nil {
			return nil
		}
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM fest_members WHERE fest_id=$1 AND user_id=$2 AND id<>$3 AND active),
 (SELECT count(*) FROM staff_tasks WHERE fest_id=$1 AND assigned_to=$2 AND status NOT IN ('COMPLETED','CANCELLED')),
 (SELECT count(*) FROM staff_shifts WHERE fest_id=$1 AND assigned_to=$2 AND status='SCHEDULED' AND ends_at>now())`, fest, user, id).Scan(&result.OtherRoles, &result.Tasks, &result.Shifts); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT e.id,e.title,s.can_checkin,s.can_swag,s.expires_at FROM event_staff s JOIN events e ON e.id=s.event_id
 WHERE s.user_id=$1 AND e.fest_id=$2 AND e.deleted_at IS NULL AND s.active AND (s.expires_at IS NULL OR s.expires_at>now())
 AND ($3::boolean OR e.department_id=$4) ORDER BY e.start_time,e.id`, user, fest, festauthz.Allow(subject, festauthz.CapFestOps, festauthz.Target{FestID: fest}), dept)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var g grantPreview
			if err := rows.Scan(&g.EventID, &g.Title, &g.Scan, &g.Kit, &g.Expires); err != nil {
				return err
			}
			result.Grants = append(result.Grants, g)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httputil.WriteJSON(w, http.StatusOK, result)
}
