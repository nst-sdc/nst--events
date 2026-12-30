// Package eventforms implements /v1/events/{eventId}/forms/* endpoints.
package eventforms

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/registrations"
)

// Handler serves /v1/events/{eventId}/forms/*.
type Handler struct {
	pool *database.AppPool
}

// NewHandler constructs an eventforms Handler.
func NewHandler(pool *database.AppPool) *Handler {
	return &Handler{pool: pool}
}

// Mount registers form routes on r (mounted at /v1/events).
func (h *Handler) Mount(r chi.Router, authn func(http.Handler) http.Handler, authz *middleware.Authorizer) {
	eventIDParam := func(r *http.Request) (uuid.UUID, error) { return httputil.ParseUUIDParam(r, "eventId") }

	r.With(authn).Get("/{eventId}/forms", h.listForms)
	r.With(authn).Get("/{eventId}/forms/{formId}", h.getForm)
	r.With(authn).Post("/{eventId}/forms/{formId}/responses", h.submitResponses)

	r.With(authn, authz.CanManageEvent(eventIDParam)).Post("/{eventId}/forms", h.createForm)
	r.With(authn, authz.CanManageEvent(eventIDParam)).Patch("/{eventId}/forms/{formId}", h.updateForm)
	r.With(authn, authz.CanManageEvent(eventIDParam)).Delete("/{eventId}/forms/{formId}", h.deleteForm)
	r.With(authn, authz.CanManageEvent(eventIDParam)).Post("/{eventId}/forms/{formId}/publish", h.publishForm)
	r.With(authn, authz.CanManageEvent(eventIDParam)).Post("/{eventId}/forms/{formId}/unpublish", h.unpublishForm)
	r.With(authn, authz.CanManageEvent(eventIDParam)).Patch("/{eventId}/forms/{formId}/fields", h.updateFields)
	r.With(authn, authz.CanManageEvent(eventIDParam)).Get("/{eventId}/forms/{formId}/responses", h.listResponses)
}

func (h *Handler) listForms(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eid, err := httputil.ParseUUIDParam(r, "eventId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var items []map[string]any
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, sErr := tx.Exec(ctx, "SELECT set_config('app.user_id', $1, true)", uid.String()); sErr != nil {
			return sErr
		}
		rows, qErr := tx.Query(ctx, `
			SELECT id, title, purpose::text, release_at, close_at, published_at, created_at
			FROM event_forms
			WHERE event_id = $1
			ORDER BY created_at DESC
		`, eid)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		items = make([]map[string]any, 0)
		for rows.Next() {
			var id uuid.UUID
			var title, purpose string
			var releaseAt, closeAt, publishedAt pgtype.Timestamptz
			var createdAt time.Time
			if sErr := rows.Scan(&id, &title, &purpose, &releaseAt, &closeAt, &publishedAt, &createdAt); sErr != nil {
				return sErr
			}
			status := "DRAFT"
			if publishedAt.Valid {
				status = "PUBLISHED"
			}
			items = append(items, map[string]any{
				"id": id.String(), "title": title, "purpose": purpose, "status": status,
				"created_at": createdAt.UTC().Format(time.RFC3339Nano),
				"eventId":    eid, "releaseAt": releaseAt, "closeAt": closeAt, "publishedAt": publishedAt, "createdAt": createdAt,
			})
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) getForm(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eid, err := httputil.ParseUUIDParam(r, "eventId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	fid, err := httputil.ParseUUIDParam(r, "formId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var resp map[string]any
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, sErr := tx.Exec(ctx, "SELECT set_config('app.user_id', $1, true)", uid.String()); sErr != nil {
			return sErr
		}
		var title, purpose string
		var publishedAt, releaseAt, closeAt pgtype.Timestamptz
		var fields json.RawMessage
		if qErr := tx.QueryRow(ctx, `
            SELECT title, purpose::text, published_at, release_at, close_at,
                COALESCE((SELECT jsonb_agg(jsonb_build_object(
                    'id',f.id,'eventId',f.event_id,'formId',f.form_id,'fieldDefinitionId',d.id,
                    'isRequired',f.is_required,'order',f."order",
                    'fieldDefinition',jsonb_build_object('id',d.id,'key',d.key,'label',d.label,
                        'fieldType',d.field_type,'isReusable',d.is_reusable,'options',d.options)
                ) ORDER BY f."order",f.id) FROM event_form_fields f JOIN field_definitions d ON d.id=f.field_definition_id
                    WHERE f.form_id=$1 AND f.event_id=$2),'[]'::jsonb)
            FROM event_forms WHERE id=$1 AND event_id=$2`, fid, eid).
			Scan(&title, &purpose, &publishedAt, &releaseAt, &closeAt, &fields); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Form not found")
			}
			return qErr
		}
		status := "DRAFT"
		if publishedAt.Valid {
			status = "PUBLISHED"
		}
		resp = map[string]any{"id": fid.String(), "event_id": eid.String(), "title": title, "purpose": purpose, "status": status,
			"eventId": eid, "fields": fields, "publishedAt": publishedAt, "releaseAt": releaseAt, "closeAt": closeAt}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) createForm(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eid, err := httputil.ParseUUIDParam(r, "eventId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Title   string `json:"title"`
		Purpose string `json:"purpose"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	if strings.TrimSpace(body.Title) == "" {
		httputil.HandleError(w, httputil.BadRequest("title is required"))
		return
	}
	if body.Purpose == "" {
		body.Purpose = "FEEDBACK"
	}
	ctx := r.Context()
	var fid uuid.UUID
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, sErr := tx.Exec(ctx, "SELECT set_config('app.user_id', $1, true)", uid.String()); sErr != nil {
			return sErr
		}
		return tx.QueryRow(ctx, `
			INSERT INTO event_forms (id, event_id, purpose, title)
			VALUES (gen_random_uuid(), $1, $2::"FormPurpose", $3)
			RETURNING id
		`, eid, body.Purpose, strings.TrimSpace(body.Title)).Scan(&fid)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"id": fid.String(), "title": strings.TrimSpace(body.Title), "status": "DRAFT"})
}

func (h *Handler) updateForm(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eid, err := httputil.ParseUUIDParam(r, "eventId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	fid, err := httputil.ParseUUIDParam(r, "formId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Title       *string `json:"title"`
		Description *string `json:"description"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, sErr := tx.Exec(ctx, "SELECT set_config('app.user_id', $1, true)", uid.String()); sErr != nil {
			return sErr
		}
		var title pgtype.Text
		if body.Title != nil {
			title = pgtype.Text{String: strings.TrimSpace(*body.Title), Valid: true}
		}
		tag, uErr := tx.Exec(ctx, `UPDATE event_forms SET title = COALESCE($3, title) WHERE id = $1 AND event_id = $2`, fid, eid, title)
		if uErr != nil {
			return uErr
		}
		if tag.RowsAffected() == 0 {
			return httputil.NotFound("Form not found")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"id": fid.String(), "status": "updated"})
}

func (h *Handler) deleteForm(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eid, err := httputil.ParseUUIDParam(r, "eventId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	fid, err := httputil.ParseUUIDParam(r, "formId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, sErr := tx.Exec(ctx, "SELECT set_config('app.user_id', $1, true)", uid.String()); sErr != nil {
			return sErr
		}
		tag, dErr := tx.Exec(ctx, `DELETE FROM event_forms WHERE id = $1 AND event_id = $2`, fid, eid)
		if dErr != nil {
			return dErr
		}
		if tag.RowsAffected() == 0 {
			return httputil.NotFound("Form not found")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) publishForm(w http.ResponseWriter, r *http.Request) {
	h.setFormStatus(w, r, "PUBLISHED")
}

func (h *Handler) unpublishForm(w http.ResponseWriter, r *http.Request) {
	h.setFormStatus(w, r, "DRAFT")
}

func (h *Handler) setFormStatus(w http.ResponseWriter, r *http.Request, status string) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eid, err := httputil.ParseUUIDParam(r, "eventId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	fid, err := httputil.ParseUUIDParam(r, "formId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, sErr := tx.Exec(ctx, "SELECT set_config('app.user_id', $1, true)", uid.String()); sErr != nil {
			return sErr
		}
		tag, uErr := tx.Exec(ctx, `UPDATE event_forms SET published_at = CASE WHEN $3 = 'PUBLISHED' THEN COALESCE(published_at, now()) ELSE NULL END WHERE id = $1 AND event_id = $2`, fid, eid, status)
		if uErr != nil {
			return uErr
		}
		if tag.RowsAffected() == 0 {
			return httputil.NotFound("Form not found")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"id": fid.String(), "status": status})
}

func (h *Handler) updateFields(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	fid, err := httputil.ParseUUIDParam(r, "formId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Fields []struct {
			FieldDefinitionID string `json:"field_definition_id"`
			IsRequired        bool   `json:"is_required"`
			DisplayOrder      int32  `json:"display_order"`
		} `json:"fields"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, sErr := tx.Exec(ctx, "SELECT set_config('app.user_id', $1, true)", uid.String()); sErr != nil {
			return sErr
		}
		var formEventID uuid.UUID
		if fErr := tx.QueryRow(ctx, `SELECT event_id FROM event_forms WHERE id = $1`, fid).Scan(&formEventID); fErr != nil {
			if errors.Is(fErr, pgx.ErrNoRows) {
				return httputil.NotFound("Form not found")
			}
			return fErr
		}
		if _, dErr := tx.Exec(ctx, `DELETE FROM event_form_fields WHERE form_id = $1`, fid); dErr != nil {
			return dErr
		}
		for _, f := range body.Fields {
			fdID, pErr := uuid.Parse(f.FieldDefinitionID)
			if pErr != nil {
				return httputil.BadRequest("invalid field_definition_id")
			}
			if _, iErr := tx.Exec(ctx, `
				INSERT INTO event_form_fields (id, event_id, form_id, field_definition_id, is_required, "order")
				VALUES (gen_random_uuid(), $1, $2, $3, $4, $5)
			`, formEventID, fid, fdID, f.IsRequired, f.DisplayOrder); iErr != nil {
				return iErr
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"status": "updated", "count": len(body.Fields)})
}

func (h *Handler) submitResponses(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	fid, err := httputil.ParseUUIDParam(r, "formId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eid, err := httputil.ParseUUIDParam(r, "eventId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Responses []struct {
			ID       string          `json:"fieldDefinitionId"`
			LegacyID string          `json:"field_definition_id"`
			Value    json.RawMessage `json:"value"`
		} `json:"responses"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	responses := make([]registrations.FormResponseInput, 0, len(body.Responses))
	ids := make([]uuid.UUID, 0, len(body.Responses))
	values := make([]string, 0, len(body.Responses))
	for _, raw := range body.Responses {
		if raw.ID == "" {
			raw.ID = raw.LegacyID
		}
		id, err := uuid.Parse(raw.ID)
		if err != nil {
			httputil.HandleError(w, httputil.BadRequest("Invalid field ID"))
			return
		}
		value := string(raw.Value)
		if value == "null" {
			value = ""
		} else if len(value) > 0 && value[0] == '"' {
			if err := json.Unmarshal(raw.Value, &value); err != nil {
				httputil.HandleError(w, httputil.BadRequest("Invalid response"))
				return
			}
		}
		responses = append(responses, registrations.FormResponseInput{FieldDefinitionID: raw.ID, Value: value})
		ids = append(ids, id)
		values = append(values, value)
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var regID uuid.UUID
		if err := tx.QueryRow(ctx, `
            SELECT er.id FROM event_forms ef
            JOIN event_registrations er ON er.event_id=ef.event_id
            WHERE ef.id=$1 AND ef.event_id=$2 AND er.user_id=$3 AND er.deleted_at IS NULL
              AND er.registration_status='REGISTERED' AND ef.published_at IS NOT NULL
              AND (ef.release_at IS NULL OR ef.release_at<=now())
              AND (ef.close_at IS NULL OR ef.close_at>now())
        `, fid, eid, uid).Scan(&regID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return httputil.Forbidden("An open form and confirmed registration are required")
			}
			return fmt.Errorf("check event form availability: %w", err)
		}
		if err := registrations.ValidateFormResponses(ctx, tx, eid, &fid, responses); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
            INSERT INTO event_registration_responses (id,event_registration_id,form_id,field_definition_id,value)
            SELECT gen_random_uuid(),$1,$2,f.id,f.value FROM unnest($3::uuid[], $4::text[]) AS f(id,value)
            ON CONFLICT (event_registration_id,form_id,field_definition_id) DO UPDATE SET value=EXCLUDED.value
        `, regID, fid, ids, values); err != nil {
			return fmt.Errorf("save event form responses: %w", err)
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"data": map[string]any{"submitted": len(body.Responses)}})
}

func (h *Handler) listResponses(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	fid, err := httputil.ParseUUIDParam(r, "formId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var items []map[string]any
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, sErr := tx.Exec(ctx, "SELECT set_config('app.user_id', $1, true)", uid.String()); sErr != nil {
			return sErr
		}
		rows, qErr := tx.Query(ctx, `
			SELECT err.id, er.user_id, err.field_definition_id, err.value, err.created_at
			FROM event_registration_responses err
			JOIN event_registrations er ON er.id = err.event_registration_id
			WHERE err.form_id = $1 AND er.deleted_at IS NULL
			ORDER BY err.created_at DESC
		`, fid)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		items = make([]map[string]any, 0)
		for rows.Next() {
			var id, rUID, fdID uuid.UUID
			var val string
			var subAt time.Time
			if sErr := rows.Scan(&id, &rUID, &fdID, &val, &subAt); sErr != nil {
				return sErr
			}
			items = append(items, map[string]any{
				"id": id.String(), "user_id": rUID.String(), "field_definition_id": fdID.String(),
				"value": val, "submitted_at": subAt.UTC().Format(time.RFC3339Nano),
			})
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"data": items})
}
