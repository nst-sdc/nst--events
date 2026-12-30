package fest

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
)

type operationInput struct {
	Kind       string     `json:"kind"`
	Department *uuid.UUID `json:"departmentId"`
	Title      string     `json:"title"`
	Detail     string     `json:"detail"`
	Quantity   int        `json:"quantity"`
	Action     string     `json:"action"`
	Version    int        `json:"version"`
}
type operationRow struct {
	ID         uuid.UUID  `json:"id"`
	Kind       string     `json:"kind"`
	Department *uuid.UUID `json:"departmentId"`
	Title      string     `json:"title"`
	Detail     string     `json:"detail"`
	Quantity   int        `json:"quantity"`
	State      string     `json:"state"`
	Version    int        `json:"version"`
	Updated    time.Time  `json:"updatedAt"`
	Created    time.Time  `json:"createdAt"`
	Author     string     `json:"author"`
	Mine       bool       `json:"mine"`
	Read       bool       `json:"read"`
	Reads      int        `json:"reads"`
}
type operationScope struct {
	ID      *uuid.UUID `json:"id"`
	Name    string     `json:"name"`
	Manager bool       `json:"manager"`
}
type operationBoard struct {
	Scopes  []operationScope `json:"scopes"`
	Entries []operationRow   `json:"entries"`
}

func (in *operationInput) validate() error {
	in.Title = strings.TrimSpace(in.Title)
	in.Detail = strings.TrimSpace(in.Detail)
	if n := utf8.RuneCountInString(in.Title); n < 3 || n > 160 || utf8.RuneCountInString(in.Detail) > 1200 {
		return httputil.BadRequest("Use a title of 3–160 characters and up to 1200 characters of detail")
	}
	switch in.Kind {
	case "INVENTORY":
		if in.Quantity < 0 || in.Quantity > 1000000 {
			return httputil.BadRequest("Invalid stock count")
		}
	case "NOTICE", "URGENT", "CHECKLIST", "HANDOVER", "HELP", "BREAK", "APPROVAL", "REPLACEMENT":
		if in.Quantity != 0 {
			return httputil.BadRequest("Only inventory has a quantity")
		}
	default:
		return httputil.BadRequest("Unknown operation")
	}
	return nil
}

func (h *Handler) operations(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var in operationInput
	var id uuid.UUID
	if r.Method != http.MethodGet {
		r.Body = http.MaxBytesReader(w, r.Body, 16384)
		if err := httputil.DecodeJSON(r, &in); err != nil {
			httputil.HandleError(w, err)
			return
		}
		if r.Method == http.MethodPost {
			err = in.validate()
		} else {
			id, err = httputil.ParseUUIDParam(r, "id")
		}
		if err != nil {
			httputil.HandleError(w, err)
			return
		}
	}
	ctx := r.Context()
	board := operationBoard{Scopes: make([]operationScope, 0, 6), Entries: make([]operationRow, 0, 32)}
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
			return httputil.Forbidden("Active Tekron staff membership required")
		}
		var previous *int
		var previousState *string
		var newState = "OPEN"
		switch r.Method {
		case http.MethodGet:
			offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
			if offset < 0 || offset > 1000000 || len(r.URL.Query().Get("q")) > 150 {
				return httputil.BadRequest("Invalid page")
			}
			return loadOperations(ctx, tx, f.ID, uid, &board, offset, r.URL.Query().Get("record"), strings.TrimSpace(r.URL.Query().Get("q")), r.URL.Query().Get("kind"), r.URL.Query().Get("open") == "1")
		case http.MethodPost:
			var permitted bool
			manage := in.Kind == "NOTICE" || in.Kind == "URGENT" || in.Kind == "CHECKLIST" || in.Kind == "INVENTORY" || (in.Kind == "HANDOVER" && in.Department == nil)
			if err := tx.QueryRow(ctx, `SELECT public.tekron_ops_scope($1,$2,$3) AND ($2::uuid IS NULL OR EXISTS(SELECT FROM departments WHERE id=$2 AND fest_id=$1 AND NOT archived))`, f.ID, in.Department, manage).Scan(&permitted); err != nil {
				return err
			}
			if !permitted {
				return httputil.Forbidden("Cannot post in this scope")
			}
			err = tx.QueryRow(ctx, `INSERT INTO staff_operations(fest_id,department_id,author_id,kind,title,detail,quantity) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`, f.ID, in.Department, uid, in.Kind, in.Title, in.Detail, in.Quantity).Scan(&id)
			if err != nil {
				return err
			}
			in.Action = "CREATE"
			in.Version = 0
		case http.MethodPatch:
			if in.Action == "READ" {
				tag, err := tx.Exec(ctx, `INSERT INTO staff_operation_reads(operation_id,user_id)
 SELECT id,$3 FROM staff_operations WHERE id=$1 AND fest_id=$2 AND kind IN ('NOTICE','URGENT') ON CONFLICT DO NOTHING`, id, f.ID, uid)
				if err != nil {
					return err
				}
				if tag.RowsAffected() == 0 {
					var seen bool
					if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM staff_operation_reads WHERE operation_id=$1 AND user_id=$2)", id, uid).Scan(&seen); err != nil {
						return err
					}
					if !seen {
						return httputil.NotFound("Announcement unavailable")
					}
				}
				return nil
			}
			var kind, state string
			var version, qty int
			var manager, mine bool
			err = tx.QueryRow(ctx, `SELECT kind,state,version,quantity,public.tekron_ops_scope(fest_id,department_id,true),author_id=$3 FROM staff_operations WHERE id=$1 AND fest_id=$2`, id, f.ID, uid).Scan(&kind, &state, &version, &qty, &manager, &mine)
			if errors.Is(err, pgx.ErrNoRows) {
				return httputil.NotFound("Operation unavailable")
			}
			if err != nil {
				return err
			}
			if !manager {
				return httputil.Forbidden("Manager access required")
			}
			if version != in.Version || state != "OPEN" {
				return httputil.Conflict("VERSION_CONFLICT", "Record changed. Refresh before continuing.")
			}
			next, quantity, err := operationTransition(kind, qty, mine, in)
			if err != nil {
				return err
			}
			previous = &qty
			previousState = &state
			newState = next
			in.Quantity = quantity
			tag, err := tx.Exec(ctx, `UPDATE staff_operations SET state=$1,quantity=$2,updated_at=now(),version=version+1 WHERE id=$3 AND version=$4`, next, quantity, id, in.Version)
			if err != nil {
				return err
			}
			if tag.RowsAffected() != 1 {
				return httputil.Conflict("VERSION_CONFLICT", "Record changed. Refresh before continuing.")
			}
		}
		_, err = tx.Exec(ctx, `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,previous_state,new_state)
 VALUES($1,$2,'STAFF_OPERATION',$3,jsonb_build_object('quantity',$7::int,'state',$8::text),
 jsonb_build_object('festId',$4::uuid,'version',$5::int,'quantity',$6::int,'state',$9::text))`, uid, "STAFF_"+in.Action, id, f.ID, in.Version+1, in.Quantity, previous, previousState, newState)
		return err
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if r.Method == http.MethodGet {
		httputil.WriteJSON(w, http.StatusOK, board)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, struct {
		ID uuid.UUID `json:"id"`
	}{id})
}

func operationTransition(kind string, qty int, mine bool, in operationInput) (string, int, error) {
	switch kind {
	case "APPROVAL", "BREAK", "REPLACEMENT":
		if mine {
			return "", 0, httputil.Forbidden("A different manager must review this request")
		}
		if in.Action == "APPROVED" || in.Action == "DECLINED" {
			return in.Action, qty, nil
		}
	case "INVENTORY":
		if in.Action == "STOCK" && in.Quantity >= 0 && in.Quantity <= 1000000 {
			return "OPEN", in.Quantity, nil
		}
	default:
		if in.Action == "DONE" {
			return "DONE", qty, nil
		}
	}
	return "", 0, httputil.BadRequest("Invalid action for this entry")
}

func loadOperations(ctx context.Context, tx pgx.Tx, festID, uid uuid.UUID, b *operationBoard, offset int, record, term, kind string, open bool) error {
	rows, err := tx.Query(ctx, `SELECT NULL::uuid,'All staff',public.tekron_ops_scope($1,NULL,true)
 UNION ALL SELECT id,name,public.tekron_ops_scope($1,id,true) FROM departments WHERE fest_id=$1 AND NOT archived AND public.tekron_ops_scope($1,id,false)`, festID)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var s operationScope
		if err := rows.Scan(&s.ID, &s.Name, &s.Manager); err != nil {
			return err
		}
		b.Scopes = append(b.Scopes, s)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	items, err := tx.Query(ctx, `SELECT o.id,o.kind,o.department_id,o.title,o.detail,o.quantity,o.state,o.version,o.updated_at,o.created_at,
 coalesce(u.full_name,'Staff'),o.author_id=$2,coalesce(bool_or(r.user_id=$2),false),count(r.user_id)
 FROM staff_operations o LEFT JOIN users u ON u.id=o.author_id LEFT JOIN staff_operation_reads r ON r.operation_id=o.id
 WHERE o.fest_id=$1 AND ($3::text='' OR o.id::text=$3)
 AND ($5::text='' OR strpos(lower(concat_ws(' ',o.title,o.detail,u.full_name)),lower($5))>0)
 AND ($6::text='' OR o.kind=$6) AND (NOT $7::boolean OR o.state='OPEN') GROUP BY o.id,u.full_name ORDER BY (o.state='OPEN') DESC,o.updated_at DESC,o.id LIMIT 200 OFFSET $4`, festID, uid, record, offset, term, kind, open)
	if err != nil {
		return err
	}
	defer items.Close()
	for items.Next() {
		var e operationRow
		if err := items.Scan(&e.ID, &e.Kind, &e.Department, &e.Title, &e.Detail, &e.Quantity, &e.State, &e.Version, &e.Updated, &e.Created, &e.Author, &e.Mine, &e.Read, &e.Reads); err != nil {
			return err
		}
		b.Entries = append(b.Entries, e)
	}
	return items.Err()
}
