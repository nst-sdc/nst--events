package fest

import (
	"errors"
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
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/notifications"
)

func (h *Handler) invalidateFestCaches() {
	h.mu.Lock()
	h.festCache = make(map[string]cacheEntry, 4)
	h.mu.Unlock()
}

func (h *Handler) getStaffCMS(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	ctx := r.Context()
	var payload map[string]any
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, slug)
		if errors.Is(fErr, pgx.ErrNoRows) {
			return httputil.NotFound("Fest not found")
		}
		if fErr != nil {
			return fErr
		}
		if rErr := h.requireCMS(ctx, tx, q, uid, f.ID); rErr != nil {
			return rErr
		}

		type sponsorRow struct {
			ID        uuid.UUID `json:"id"`
			Name      string    `json:"name"`
			LogoURL   string    `json:"logoUrl"`
			Link      *string   `json:"link"`
			Tier      string    `json:"tier"`
			SortOrder int32     `json:"sortOrder"`
			Visible   bool      `json:"visible"`
		}
		sponsors := make([]sponsorRow, 0, 16)
		sRows, sErr := tx.Query(ctx, `SELECT id, name, logo_url, link, tier, sort_order, visible FROM sponsors WHERE fest_id = $1 ORDER BY sort_order ASC, name ASC`, f.ID)
		if sErr != nil {
			return sErr
		}
		defer sRows.Close()
		for sRows.Next() {
			var s sponsorRow
			if err := sRows.Scan(&s.ID, &s.Name, &s.LogoURL, &s.Link, &s.Tier, &s.SortOrder, &s.Visible); err != nil {
				return err
			}
			sponsors = append(sponsors, s)
		}
		if err := sRows.Err(); err != nil {
			return err
		}

		type schedRow struct {
			ID        uuid.UUID  `json:"id"`
			EventID   *uuid.UUID `json:"eventId"`
			Title     string     `json:"title"`
			StartsAt  time.Time  `json:"startsAt"`
			EndsAt    time.Time  `json:"endsAt"`
			Venue     *string    `json:"venue"`
			SortOrder int32      `json:"sortOrder"`
			Visible   bool       `json:"visible"`
		}
		schedule := make([]schedRow, 0, 32)
		scRows, scErr := tx.Query(ctx, `SELECT id, event_id, title, starts_at, ends_at, venue, sort_order, visible FROM schedule_items WHERE fest_id = $1 ORDER BY starts_at ASC, sort_order ASC`, f.ID)
		if scErr != nil {
			return scErr
		}
		defer scRows.Close()
		for scRows.Next() {
			var sc schedRow
			if err := scRows.Scan(&sc.ID, &sc.EventID, &sc.Title, &sc.StartsAt, &sc.EndsAt, &sc.Venue, &sc.SortOrder, &sc.Visible); err != nil {
				return err
			}
			schedule = append(schedule, sc)
		}
		if err := scRows.Err(); err != nil {
			return err
		}

		type faqRow struct {
			ID        uuid.UUID `json:"id"`
			Question  string    `json:"question"`
			Answer    string    `json:"answer"`
			SortOrder int32     `json:"sortOrder"`
			Visible   bool      `json:"visible"`
		}
		faqs := make([]faqRow, 0, 32)
		fqRows, fqErr := tx.Query(ctx, `SELECT id, question, answer, sort_order, visible FROM faq_items WHERE fest_id = $1 ORDER BY sort_order ASC`, f.ID)
		if fqErr != nil {
			return fqErr
		}
		defer fqRows.Close()
		for fqRows.Next() {
			var fq faqRow
			if err := fqRows.Scan(&fq.ID, &fq.Question, &fq.Answer, &fq.SortOrder, &fq.Visible); err != nil {
				return err
			}
			faqs = append(faqs, fq)
		}
		if err := fqRows.Err(); err != nil {
			return err
		}

		payload = map[string]any{"festId": f.ID, "sponsors": sponsors, "schedule": schedule, "faqs": faqs}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, payload)
}

func (h *Handler) createSponsor(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	var body struct {
		Name      string  `json:"name"`
		LogoURL   string  `json:"logoUrl"`
		Link      *string `json:"link"`
		Tier      string  `json:"tier"`
		SortOrder int32   `json:"sortOrder"`
		Visible   *bool   `json:"visible"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	if strings.TrimSpace(body.Name) == "" || strings.TrimSpace(body.LogoURL) == "" {
		httputil.HandleError(w, httputil.BadRequest("Sponsor name and logoUrl are required"))
		return
	}
	vis := true
	if body.Visible != nil {
		vis = *body.Visible
	}
	tier := strings.TrimSpace(body.Tier)
	if tier == "" {
		tier = "Partner"
	}

	ctx := r.Context()
	var id uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, slug)
		if fErr != nil {
			return httputil.NotFound("Fest not found")
		}
		if rErr := h.requireCMS(ctx, tx, q, uid, f.ID); rErr != nil {
			return rErr
		}
		if qErr := tx.QueryRow(ctx, `
			INSERT INTO sponsors (id, fest_id, name, logo_url, link, tier, sort_order, visible)
			VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7)
			RETURNING id
		`, f.ID, strings.TrimSpace(body.Name), strings.TrimSpace(body.LogoURL), body.Link, tier, body.SortOrder, vis).Scan(&id); qErr != nil {
			return qErr
		}
		if err := writeAuditLog(ctx, tx, uid, id, "CMS_SPONSOR_CREATE", nil, map[string]any{"name": body.Name}, r.RemoteAddr); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.invalidateFestCaches()
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"id": id})
}

func (h *Handler) updateSponsor(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	id, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Name      string  `json:"name"`
		LogoURL   string  `json:"logoUrl"`
		Link      *string `json:"link"`
		Tier      string  `json:"tier"`
		SortOrder int32   `json:"sortOrder"`
		Visible   bool    `json:"visible"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		var festID uuid.UUID
		var prevName string
		if qErr := tx.QueryRow(ctx, `SELECT fest_id, name FROM sponsors WHERE id = $1`, id).Scan(&festID, &prevName); qErr != nil {
			return httputil.NotFound("Sponsor not found")
		}
		if rErr := h.requireCMS(ctx, tx, q, uid, festID); rErr != nil {
			return rErr
		}
		if _, uErr := tx.Exec(ctx, `
			UPDATE sponsors SET name = $2, logo_url = $3, link = $4, tier = $5, sort_order = $6, visible = $7, updated_at = NOW()
			WHERE id = $1
		`, id, strings.TrimSpace(body.Name), strings.TrimSpace(body.LogoURL), body.Link, strings.TrimSpace(body.Tier), body.SortOrder, body.Visible); uErr != nil {
			return uErr
		}
		return writeAuditLog(ctx, tx, uid, id, "CMS_SPONSOR_UPDATE", map[string]any{"name": prevName}, map[string]any{"name": strings.TrimSpace(body.Name), "tier": strings.TrimSpace(body.Tier), "visible": body.Visible}, r.RemoteAddr)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.invalidateFestCaches()
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"updated": true})
}

func (h *Handler) deleteSponsor(w http.ResponseWriter, r *http.Request) {
	h.deleteFestCMSRow(w, r, "sponsors")
}

func (h *Handler) createScheduleItem(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	var body struct {
		Title     string    `json:"title"`
		EventID   *string   `json:"eventId"`
		StartsAt  time.Time `json:"startsAt"`
		EndsAt    time.Time `json:"endsAt"`
		Venue     *string   `json:"venue"`
		SortOrder int32     `json:"sortOrder"`
		Visible   *bool     `json:"visible"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	if strings.TrimSpace(body.Title) == "" || body.StartsAt.IsZero() || !body.EndsAt.After(body.StartsAt) {
		httputil.HandleError(w, httputil.BadRequest("Title and valid startsAt < endsAt are required"))
		return
	}
	var evID pgtype.UUID
	if body.EventID != nil && strings.TrimSpace(*body.EventID) != "" {
		parsed, pErr := uuid.Parse(strings.TrimSpace(*body.EventID))
		if pErr != nil || parsed == uuid.Nil {
			httputil.HandleError(w, httputil.BadRequest("Invalid eventId UUID"))
			return
		}
		evID = pgtype.UUID{Bytes: parsed, Valid: true}
	}
	vis := true
	if body.Visible != nil {
		vis = *body.Visible
	}

	ctx := r.Context()
	var id uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, slug)
		if fErr != nil {
			return httputil.NotFound("Fest not found")
		}
		if rErr := h.requireCMS(ctx, tx, q, uid, f.ID); rErr != nil {
			return rErr
		}
		if qErr := tx.QueryRow(ctx, `
			INSERT INTO schedule_items (id, fest_id, event_id, title, starts_at, ends_at, venue, sort_order, visible)
			VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8)
			RETURNING id
		`, f.ID, evID, strings.TrimSpace(body.Title), body.StartsAt.UTC(), body.EndsAt.UTC(), body.Venue, body.SortOrder, vis).Scan(&id); qErr != nil {
			return qErr
		}
		if err := writeAuditLog(ctx, tx, uid, id, "CMS_SCHEDULE_CREATE", nil, map[string]any{"title": body.Title}, r.RemoteAddr); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.invalidateFestCaches()
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"id": id})
}

func (h *Handler) updateScheduleItem(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	id, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Title     string    `json:"title"`
		StartsAt  time.Time `json:"startsAt"`
		EndsAt    time.Time `json:"endsAt"`
		Venue     *string   `json:"venue"`
		SortOrder int32     `json:"sortOrder"`
		Visible   bool      `json:"visible"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	if strings.TrimSpace(body.Title) == "" || !body.EndsAt.After(body.StartsAt) {
		httputil.HandleError(w, httputil.BadRequest("Title and valid startsAt < endsAt are required"))
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		var festID uuid.UUID
		var prevTitle string
		var linkedEventID pgtype.UUID
		var prevStartsAt, prevEndsAt time.Time
		var prevVenue pgtype.Text
		if qErr := tx.QueryRow(ctx, `SELECT fest_id, title, event_id, starts_at, ends_at, venue FROM schedule_items WHERE id = $1`, id).Scan(&festID, &prevTitle, &linkedEventID, &prevStartsAt, &prevEndsAt, &prevVenue); qErr != nil {
			return httputil.NotFound("Schedule item not found")
		}
		if rErr := h.requireCMS(ctx, tx, q, uid, festID); rErr != nil {
			return rErr
		}
		if _, uErr := tx.Exec(ctx, `
			UPDATE schedule_items SET title = $2, starts_at = $3, ends_at = $4, venue = $5, sort_order = $6, visible = $7, updated_at = NOW()
			WHERE id = $1
		`, id, strings.TrimSpace(body.Title), body.StartsAt.UTC(), body.EndsAt.UTC(), body.Venue, body.SortOrder, body.Visible); uErr != nil {
			return uErr
		}
		newVenue := ""
		if body.Venue != nil {
			newVenue = strings.TrimSpace(*body.Venue)
		}
		prevVenueStr := ""
		if prevVenue.Valid {
			prevVenueStr = strings.TrimSpace(prevVenue.String)
		}
		if linkedEventID.Valid && (!prevStartsAt.Equal(body.StartsAt.UTC()) || !prevEndsAt.Equal(body.EndsAt.UTC()) || prevVenueStr != newVenue) {
			evID := uuid.UUID(linkedEventID.Bytes)
			rows, rErr := tx.Query(ctx, `
				SELECT DISTINCT user_id FROM event_registrations
				WHERE event_id = $1 AND registration_status = 'REGISTERED' AND deleted_at IS NULL
			`, evID)
			if rErr != nil {
				return rErr
			}
			var recipientIDs []uuid.UUID
			for rows.Next() {
				var rid uuid.UUID
				if sErr := rows.Scan(&rid); sErr != nil {
					rows.Close()
					return sErr
				}
				recipientIDs = append(recipientIDs, rid)
			}
			rows.Close()
			if err := rows.Err(); err != nil {
				return err
			}
			changeBody := "The event schedule has been updated."
			if prevVenueStr != newVenue && newVenue != "" {
				changeBody = "Venue changed to " + newVenue + "."
			}
			startKey := body.StartsAt.UTC().Format(time.RFC3339)
			endKey := body.EndsAt.UTC().Format(time.RFC3339)
			for _, recipientID := range recipientIDs {
				if nErr := notifications.Enqueue(ctx, tx, notifications.EnqueueParams{
					UserID:            recipientID,
					Type:              "SCHEDULE_VENUE_CHANGE",
					Title:             "Schedule updated: " + strings.TrimSpace(body.Title),
					Body:              changeBody,
					PreferenceGate:    "event_reminders",
					Priority:          "HIGH",
					IdempotencyString: "SCHEDULE:" + id.String() + ":" + startKey + ":" + endKey + ":" + newVenue + ":" + recipientID.String(),
					Metadata: map[string]any{
						"entity_ids": map[string]any{
							"event_id": evID.String(),
						},
						"routing": map[string]any{
							"fallback": "/tekron/schedule",
						},
					},
				}); nErr != nil {
					return nErr
				}
			}
		}
		return writeAuditLog(ctx, tx, uid, id, "CMS_SCHEDULE_UPDATE", map[string]any{"title": prevTitle}, map[string]any{"title": strings.TrimSpace(body.Title), "visible": body.Visible}, r.RemoteAddr)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.invalidateFestCaches()
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"updated": true})
}

func (h *Handler) deleteScheduleItem(w http.ResponseWriter, r *http.Request) {
	h.deleteFestCMSRow(w, r, "schedule_items")
}

func (h *Handler) createFAQItem(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	var body struct {
		Question  string `json:"question"`
		Answer    string `json:"answer"`
		SortOrder int32  `json:"sortOrder"`
		Visible   *bool  `json:"visible"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	if strings.TrimSpace(body.Question) == "" || strings.TrimSpace(body.Answer) == "" {
		httputil.HandleError(w, httputil.BadRequest("Question and answer are required"))
		return
	}
	vis := true
	if body.Visible != nil {
		vis = *body.Visible
	}
	ctx := r.Context()
	var id uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, slug)
		if fErr != nil {
			return httputil.NotFound("Fest not found")
		}
		if rErr := h.requireCMS(ctx, tx, q, uid, f.ID); rErr != nil {
			return rErr
		}
		if qErr := tx.QueryRow(ctx, `
			INSERT INTO faq_items (id, fest_id, question, answer, sort_order, visible)
			VALUES (gen_random_uuid(), $1, $2, $3, $4, $5)
			RETURNING id
		`, f.ID, strings.TrimSpace(body.Question), strings.TrimSpace(body.Answer), body.SortOrder, vis).Scan(&id); qErr != nil {
			return qErr
		}
		if err := writeAuditLog(ctx, tx, uid, id, "CMS_FAQ_CREATE", nil, map[string]any{"question": body.Question}, r.RemoteAddr); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.invalidateFestCaches()
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"id": id})
}

func (h *Handler) updateFAQItem(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	id, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Question  string `json:"question"`
		Answer    string `json:"answer"`
		SortOrder int32  `json:"sortOrder"`
		Visible   bool   `json:"visible"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		var festID uuid.UUID
		var prevQ string
		if qErr := tx.QueryRow(ctx, `SELECT fest_id, question FROM faq_items WHERE id = $1`, id).Scan(&festID, &prevQ); qErr != nil {
			return httputil.NotFound("FAQ not found")
		}
		if rErr := h.requireCMS(ctx, tx, q, uid, festID); rErr != nil {
			return rErr
		}
		if _, uErr := tx.Exec(ctx, `
			UPDATE faq_items SET question = $2, answer = $3, sort_order = $4, visible = $5, updated_at = NOW()
			WHERE id = $1
		`, id, strings.TrimSpace(body.Question), strings.TrimSpace(body.Answer), body.SortOrder, body.Visible); uErr != nil {
			return uErr
		}
		return writeAuditLog(ctx, tx, uid, id, "CMS_FAQ_UPDATE", map[string]any{"question": prevQ}, map[string]any{"question": strings.TrimSpace(body.Question), "visible": body.Visible}, r.RemoteAddr)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.invalidateFestCaches()
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"updated": true})
}

func (h *Handler) deleteFAQItem(w http.ResponseWriter, r *http.Request) {
	h.deleteFestCMSRow(w, r, "faq_items")
}

func (h *Handler) deleteFestCMSRow(w http.ResponseWriter, r *http.Request, table string) {
	uid, err := httputil.RequireUserID(r)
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
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		if qErr := tx.QueryRow(ctx, `SELECT fest_id FROM `+table+` WHERE id = $1`, id).Scan(&festID); qErr != nil {
			return httputil.NotFound("Record not found")
		}
		if permErr := h.requireCMS(ctx, tx, nil, uid, festID); permErr != nil {
			return permErr
		}
		if _, dErr := tx.Exec(ctx, `DELETE FROM `+table+` WHERE id = $1`, id); dErr != nil {
			return dErr
		}
		action := "CMS_DELETE"
		switch table {
		case "sponsors":
			action = "CMS_SPONSOR_DELETE"
		case "schedule_items":
			action = "CMS_SCHEDULE_DELETE"
		case "faq_items":
			action = "CMS_FAQ_DELETE"
		}
		return writeAuditLog(ctx, tx, uid, id, action, map[string]any{"table": table, "festId": festID.String()}, nil, r.RemoteAddr)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.invalidateFestCaches()
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"deleted": true})
}
