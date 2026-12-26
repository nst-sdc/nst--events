package fest

import (
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
)

type deskRow struct {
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
