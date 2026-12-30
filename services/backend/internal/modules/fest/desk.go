package fest

import (
	"net/http"
	"strconv"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
)

type deskRow struct {
	Kit           *time.Time `json:"kit"`
	Payment       *string    `json:"payment"`
	Certificates  int        `json:"certificates"`
	Tickets       int        `json:"tickets"`
	ID            uuid.UUID  `json:"id"`
	Name          string     `json:"name"`
	Ticket        string     `json:"ticket"`
	Team          string     `json:"team"`
	Status        string     `json:"status"`
	Checked       *time.Time `json:"checked"`
	Gate          string     `json:"gate"`
	Meal          bool       `json:"meal"`
	Exited        bool       `json:"exited"`
	Position      *int       `json:"position"`
	Capacity      *int       `json:"capacity"`
	Review        string     `json:"review"`
	Reason        string     `json:"reason"`
	RequestedByMe bool       `json:"requestedByMe"`
	CanPromote    bool       `json:"canPromote"`
}

func (h *Handler) eventDesk(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	event, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var in struct {
		ID     uuid.UUID `json:"id"`
		Action string    `json:"action"`
		Reason string    `json:"reason"`
	}
	if r.Method == http.MethodPost {
		if err := httputil.DecodeJSON(r, &in); err != nil {
			httputil.HandleError(w, err)
			return
		}
		switch in.Action {
		case "RESEND", "PROMOTE", "MEAL", "EXIT", "REQUEST_BLOCK", "APPROVE_BLOCK", "CLEAR_BLOCK":
		default:
			httputil.HandleError(w, httputil.BadRequest("Unknown desk action"))
			return
		}
	}
	out := make([]deskRow, 0, 64)
	paged := r.Method == http.MethodGet && r.URL.Query().Get("page") != ""
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	if paged && (page < 1 || page > 20000 || len(r.URL.Query().Get("q")) > 150) {
		httputil.HandleError(w, httputil.BadRequest("Invalid participant filter"))
		return
	}
	var result struct {
		Rows       []deskRow      `json:"rows"`
		Inside     int            `json:"inside"`
		Registered int            `json:"registered"`
		Admitted   int            `json:"admitted"`
		Capacity   *int           `json:"capacity"`
		First      *uuid.UUID     `json:"firstWaiting"`
		Total      int            `json:"total"`
		Gates      map[string]int `json:"gates"`
		Teams      map[string]struct {
			Total   int `json:"total"`
			Present int `json:"present"`
		} `json:"teams"`
	}

	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var allowed bool
		if err := tx.QueryRow(ctx, "SELECT public.tekron_desk_manager($1)", event).Scan(&allowed); err != nil {
			return err
		}
		if !allowed {
			return httputil.Forbidden("Event manager required")
		}
		if r.Method == http.MethodPost {
			var done bool
			if in.Action == "REQUEST_BLOCK" || in.Action == "APPROVE_BLOCK" || in.Action == "CLEAR_BLOCK" {
				if err := tx.QueryRow(ctx, "SELECT public.tekron_review_entry($1,$2,$3,$4)", event, in.ID, in.Action, in.Reason).Scan(&done); err != nil {
					return err
				}
				if !done {
					return httputil.Conflict("REVIEW_UNAVAILABLE", "Check the latest restriction status. A different manager must approve.")
				}
				return nil
			}
			if err := tx.QueryRow(ctx, "SELECT public.tekron_desk_record($1,$2,$3)", event, in.ID, in.Action).Scan(&done); err != nil {
				return err
			}
			if !done {
				return httputil.Conflict("DESK_UNAVAILABLE", "Already processed or ineligible. Check attendance, capacity and waitlist order. Resends have a ten-minute cooldown.")
			}
			return nil
		}
		if paged {
			return tx.QueryRow(ctx, `WITH roster AS MATERIALIZED (
 SELECT *,count(*) OVER(PARTITION BY ticket) copies FROM public.tekron_desk_rows($1)
 ), matches AS (
 SELECT * FROM roster WHERE strpos(lower(concat_ws(' ',participant,ticket,team,reg)),lower($2))>0 AND
 CASE $3::text WHEN '' THEN true WHEN 'missing' THEN team<>'' AND checked IS NULL AND status='REGISTERED'
 WHEN 'inside' THEN checked IS NOT NULL AND NOT departed WHEN 'duplicates' THEN ticket<>'' AND copies>1 ELSE status=$3 END
 ), visible AS (SELECT reg id,participant name,ticket,team,status,checked,gate,meal,departed exited,position_no "position",capacity,can_promote "canPromote",review,reason,requested_by_me "requestedByMe"
 FROM matches ORDER BY position_no NULLS LAST,reg LIMIT 50 OFFSET $4)
 , details AS (SELECT * FROM public.tekron_desk_details($1,ARRAY(SELECT id FROM visible)))
 SELECT coalesce((SELECT jsonb_agg(to_jsonb(v)||jsonb_build_object('kit',d.kit_at,'payment',d.payment,'certificates',d.certificates,'tickets',d.tickets) ORDER BY v."position" NULLS LAST,v.id)
 FROM visible v LEFT JOIN details d ON v.id=d.registration_id),'[]'::jsonb),
 count(*) FILTER(WHERE checked IS NOT NULL AND NOT departed),count(*) FILTER(WHERE status='REGISTERED'),count(checked),max(capacity),
 (SELECT reg FROM roster WHERE status='WAITLISTED' ORDER BY position_no NULLS LAST,reg LIMIT 1),
 (SELECT count(*) FROM matches),
 (SELECT jsonb_object_agg(place,n) FROM (SELECT coalesce(nullif(gate,''),'Unlabelled') place,count(*) n FROM roster WHERE checked IS NOT NULL GROUP BY 1) g),
 (SELECT jsonb_object_agg(team,jsonb_build_object('total',n,'present',present)) FROM
 (SELECT team,count(*) n,count(checked) present FROM roster WHERE status='REGISTERED' AND team<>'' AND team IN (SELECT team FROM visible) GROUP BY team) t)
 FROM roster`, event, r.URL.Query().Get("q"), r.URL.Query().Get("filter"), (page-1)*50).Scan(&result.Rows, &result.Inside, &result.Registered, &result.Admitted, &result.Capacity, &result.First, &result.Total, &result.Gates, &result.Teams)
		}
		rows, err := tx.Query(ctx, "SELECT * FROM public.tekron_desk_rows($1)", event)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var row deskRow
			if err := rows.Scan(&row.ID, &row.Name, &row.Ticket, &row.Team, &row.Status, &row.Checked, &row.Gate, &row.Meal, &row.Exited, &row.Position, &row.Capacity, &row.CanPromote, &row.Review, &row.Reason, &row.RequestedByMe); err != nil {
				return err
			}
			out = append(out, row)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	if r.Method == http.MethodPost {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if paged {
		httputil.WriteJSON(w, http.StatusOK, result)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, out)
}

type staffSession struct {
	ID      uuid.UUID `json:"id"`
	Device  string    `json:"device"`
	Started time.Time `json:"started"`
	Expires time.Time `json:"expires"`
}

func (h *Handler) staffSessions(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var family uuid.UUID
	if r.Method == http.MethodDelete {
		family, err = httputil.ParseUUIDParam(r, "id")
		if err != nil {
			httputil.HandleError(w, err)
			return
		}
	}
	out := make([]staffSession, 0, 4)
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, err := q.GetFestBySlug(ctx, "tekron")
		if err != nil {
			return err
		}
		var member bool
		if err := tx.QueryRow(ctx, "SELECT public.tekron_ops_scope($1,NULL,false)", f.ID).Scan(&member); err != nil {
			return err
		}
		if !member {
			return httputil.Forbidden("Staff access required")
		}
		if r.Method == http.MethodDelete {
			tag, err := tx.Exec(ctx, `UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND family_id=$2 AND revoked_at IS NULL`, uid, family)
			if err != nil {
				return err
			}
			if tag.RowsAffected() == 0 {
				return httputil.NotFound("Session no longer active")
			}
			return nil
		}
		rows, err := tx.Query(ctx, `SELECT DISTINCT ON(family_id) family_id,coalesce(user_agent,'Unknown device'),created_at,expires_at FROM refresh_tokens WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now() ORDER BY family_id,created_at DESC`, uid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var item staffSession
			if err := rows.Scan(&item.ID, &item.Device, &item.Started, &item.Expires); err != nil {
				return err
			}
			out = append(out, item)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	if r.Method == http.MethodDelete {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, out)
}
