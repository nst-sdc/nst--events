package tekronresults

import (
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5/pgconn"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
)

func (h *Handler) publicEventResults(w http.ResponseWriter, r *http.Request) {
	festSlug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	eventSlug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "eventSlug")))
	ctx := r.Context()

	type entryRow struct {
		Placement *int    `json:"placement"`
		Label     *string `json:"label"`
		Name      *string `json:"name"`
		TeamName  *string `json:"teamName"`
		Points    int     `json:"points"`
		PrizeNote *string `json:"prizeNote"`
	}
	type resultGroup struct {
		Kind        string     `json:"kind"`
		Version     int        `json:"version"`
		PublishedAt *time.Time `json:"publishedAt"`
		Entries     []entryRow `json:"entries"`
	}
	out := make([]resultGroup, 0, 2)

	err := database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var eventID uuid.UUID
		if qErr := tx.QueryRow(ctx, `
			SELECT e.id FROM events e
			JOIN fests f ON f.id = e.fest_id
			WHERE f.slug = $1 AND e.slug = $2 AND f.status='PUBLISHED' AND e.fest_visibility IN ('PUBLISHED','ENDED') AND e.deleted_at IS NULL
		`, festSlug, eventSlug).Scan(&eventID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Published event not found")
			}
			return qErr
		}

		resRows, qErr := tx.Query(ctx, `
			SELECT id, kind::text, version, published_at
			FROM fest_results
			WHERE event_id = $1 AND status = 'PUBLISHED'
			ORDER BY kind ASC, version DESC
		`, eventID)
		if qErr != nil {
			return qErr
		}
		type resMeta struct {
			id          uuid.UUID
			kind        string
			version     int
			publishedAt *time.Time
		}
		metas := make([]resMeta, 0, 2)
		for resRows.Next() {
			var m resMeta
			if sErr := resRows.Scan(&m.id, &m.kind, &m.version, &m.publishedAt); sErr != nil {
				resRows.Close()
				return sErr
			}
			metas = append(metas, m)
		}
		resRows.Close()
		if resRows.Err() != nil {
			return resRows.Err()
		}

		for _, m := range metas {
			eRows, eErr := tx.Query(ctx, `
				SELECT fre.placement, fre.label, fre.full_name, fre.team_name, fre.points_awarded, fre.prize_note
                FROM public.tekron_public_results($1) fre
                ORDER BY fre.placement ASC NULLS LAST, fre.created_at ASC
			`, m.id)
			if eErr != nil {
				return eErr
			}
			entries := make([]entryRow, 0, 8)
			for eRows.Next() {
				var er entryRow
				if sErr := eRows.Scan(&er.Placement, &er.Label, &er.Name, &er.TeamName, &er.Points, &er.PrizeNote); sErr != nil {
					eRows.Close()
					return sErr
				}
				entries = append(entries, er)
			}
			eRows.Close()
			if eRows.Err() != nil {
				return eRows.Err()
			}
			out = append(out, resultGroup{
				Kind:        m.kind,
				Version:     m.version,
				PublishedAt: m.publishedAt,
				Entries:     entries,
			})
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

func (h *Handler) getStaffEventResults(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()

	type entryRow struct {
		ID              uuid.UUID  `json:"id"`
		Placement       *int       `json:"placement"`
		Label           *string    `json:"label"`
		UserID          *uuid.UUID `json:"userId"`
		UserName        *string    `json:"userName"`
		TeamID          *uuid.UUID `json:"teamId"`
		TeamName        *string    `json:"teamName"`
		Points          int        `json:"points"`
		PrizeNote       *string    `json:"prizeNote"`
		PrizeHandedOver bool       `json:"prizeHandedOver"`
		HandoverAt      *time.Time `json:"handoverAt"`
		HandoverNote    *string    `json:"handoverNote"`
	}
	type resultGroup struct {
		ID          uuid.UUID  `json:"id"`
		Kind        string     `json:"kind"`
		Revision    string     `json:"revision"`
		Status      string     `json:"status"`
		Version     int        `json:"version"`
		PublishedAt *time.Time `json:"publishedAt"`
		Entries     []entryRow `json:"entries"`
	}
	type eligiblePerson struct {
		UserID   uuid.UUID `json:"userId"`
		FullName string    `json:"fullName"`
		Email    string    `json:"email"`
	}
	type eligibleTeam struct {
		TeamID   uuid.UUID `json:"teamId"`
		TeamName string    `json:"teamName"`
		JoinCode string    `json:"joinCode"`
	}

	results := make([]resultGroup, 0, 2)
	people := make([]eligiblePerson, 0, 32)
	teams := make([]eligibleTeam, 0, 16)

	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if pErr := h.requireEventPublisher(ctx, tx, uid, eventID); pErr != nil {
			return pErr
		}
		resRows, qErr := tx.Query(ctx, `
			SELECT id, kind::text, status::text, version, published_at,xmin::text
			FROM fest_results
			WHERE event_id = $1
			ORDER BY kind ASC, version DESC
		`, eventID)
		if qErr != nil {
			return qErr
		}
		type meta struct {
			id          uuid.UUID
			kind        string
			status      string
			revision    string
			version     int
			publishedAt *time.Time
		}
		metas := make([]meta, 0, 2)
		for resRows.Next() {
			var m meta
			if sErr := resRows.Scan(&m.id, &m.kind, &m.status, &m.version, &m.publishedAt, &m.revision); sErr != nil {
				resRows.Close()
				return sErr
			}
			metas = append(metas, m)
		}
		resRows.Close()
		if resRows.Err() != nil {
			return resRows.Err()
		}
		for _, m := range metas {
			eRows, eErr := tx.Query(ctx, `
				SELECT fre.id, fre.placement, fre.label, fre.user_id, u.full_name, fre.team_id, t.name,
				       fre.points_awarded, fre.prize_note, fre.prize_handed_over, fre.handover_at, fre.handover_note
				FROM fest_result_entries fre
				LEFT JOIN users u ON u.id = fre.user_id
				LEFT JOIN teams t ON t.id = fre.team_id
				WHERE fre.result_id = $1
				ORDER BY fre.placement ASC NULLS LAST, fre.created_at ASC
			`, m.id)
			if eErr != nil {
				return eErr
			}
			entries := make([]entryRow, 0, 8)
			for eRows.Next() {
				var er entryRow
				if sErr := eRows.Scan(
					&er.ID, &er.Placement, &er.Label, &er.UserID, &er.UserName,
					&er.TeamID, &er.TeamName, &er.Points, &er.PrizeNote,
					&er.PrizeHandedOver, &er.HandoverAt, &er.HandoverNote,
				); sErr != nil {
					eRows.Close()
					return sErr
				}
				entries = append(entries, er)
			}
			eRows.Close()
			if eRows.Err() != nil {
				return eRows.Err()
			}
			results = append(results, resultGroup{
				ID:       m.id,
				Kind:     m.kind,
				Revision: m.revision, Status: m.status,
				Version:     m.version,
				PublishedAt: m.publishedAt,
				Entries:     entries,
			})
		}

		pRows, pErr := tx.Query(ctx, `
			SELECT DISTINCT user_id,full_name,email FROM public.tekron_result_attendees($1) ORDER BY full_name`, eventID)
		if pErr != nil {
			return pErr
		}
		defer pRows.Close()
		for pRows.Next() {
			var p eligiblePerson
			if sErr := pRows.Scan(&p.UserID, &p.FullName, &p.Email); sErr != nil {
				return sErr
			}
			people = append(people, p)
		}
		if pRows.Err() != nil {
			return pRows.Err()
		}

		tRows, tErr := tx.Query(ctx, `
			SELECT DISTINCT team_id,team_name,join_code FROM public.tekron_result_attendees($1) WHERE team_id IS NOT NULL ORDER BY team_name`, eventID)
		if tErr != nil {
			return tErr
		}
		defer tRows.Close()
		for tRows.Next() {
			var tm eligibleTeam
			if sErr := tRows.Scan(&tm.TeamID, &tm.TeamName, &tm.JoinCode); sErr != nil {
				return sErr
			}
			teams = append(teams, tm)
		}
		return tRows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"results":            results,
		"eligiblePeople":     people,
		"eligibleTeams":      teams,
		"checkedInCount":     len(people),
		"checkedInTeamCount": len(teams),
	})
}

func (h *Handler) withdrawResult(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	kind := strings.ToUpper(strings.TrimSpace(chi.URLParam(r, "kind")))
	if kind != "SHORTLIST" && kind != "FINAL" {
		httputil.HandleError(w, httputil.BadRequest("kind must be SHORTLIST or FINAL"))
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	_ = httputil.DecodeJSON(r, &body)
	reason := strings.TrimSpace(body.Reason)
	if reason == "" {
		reason = "Withdrawn by event staff"
	}

	ctx := r.Context()
	var resultID uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if pErr := h.requireEventPublisher(ctx, tx, uid, eventID); pErr != nil {
			return pErr
		}
		if qErr := tx.QueryRow(ctx, `
			UPDATE fest_results
			SET status = 'WITHDRAWN', updated_at = NOW()
			WHERE event_id = $1 AND kind = $2::"FestResultKind" AND status='PUBLISHED'
			RETURNING id
		`, eventID, kind).Scan(&resultID); qErr != nil {
			var violation *pgconn.PgError
			if errors.As(qErr, &violation) && violation.Code == "23514" {
				return httputil.Conflict("AWARD_LOCKED", "Check the frozen campus roster and fulfilled awards")
			}
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Result not found")
			}
			return qErr
		}
		if kind == "FINAL" {
			if _, err := tx.Exec(ctx, "SELECT public.tekron_apply_final($1,$2)", resultID, reason); err != nil {
				return err
			}
		}
		metaJSON, _ := json.Marshal(map[string]any{"eventId": eventID, "kind": kind, "reason": reason})
		_, aErr := tx.Exec(ctx, `
			INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address)
			VALUES ($1, 'RESULT_WITHDRAWN', 'TEKRON_RESULT', $2, $3::jsonb, $4)
		`, uid, resultID, string(metaJSON), r.RemoteAddr)
		return aErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.mu.Lock()
	h.cache = make(map[string]cacheEntry, 8)
	h.mu.Unlock()
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"withdrawn": true, "kind": kind, "resultId": resultID})
}

func (h *Handler) updatePrizeHandover(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	entryID, err := httputil.ParseUUIDParam(r, "entryId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		PrizeHandedOver bool   `json:"prizeHandedOver"`
		Note            string `json:"note"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}

	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if pErr := h.requireEventPublisher(ctx, tx, uid, eventID); pErr != nil {
			return pErr
		}
		var handoverAt *time.Time
		var handoverBy *uuid.UUID
		if body.PrizeHandedOver {
			now := time.Now().UTC()
			handoverAt = &now
			handoverBy = &uid
		}
		tag, uErr := tx.Exec(ctx, `
			UPDATE fest_result_entries fre
			SET prize_handed_over = $2,
			    handover_at = $3,
			    handover_by = $4,
			    handover_note = NULLIF($5, '')
			FROM fest_results fr
			WHERE fre.id = $1 AND fre.result_id = fr.id AND fr.event_id = $6
		`, entryID, body.PrizeHandedOver, handoverAt, handoverBy, strings.TrimSpace(body.Note), eventID)
		if uErr != nil {
			var violation *pgconn.PgError
			if errors.As(uErr, &violation) && violation.Code == "23514" {
				return httputil.Conflict("HANDOVER_BLOCKED", "Settle appeals, verify documents, issue passes and finalize accommodation first")
			}
			return uErr
		}
		if tag.RowsAffected() == 0 {
			return httputil.NotFound("Result entry not found for this event")
		}
		metaJSON, _ := json.Marshal(map[string]any{
			"eventId":         eventID,
			"entryId":         entryID,
			"prizeHandedOver": body.PrizeHandedOver,
			"note":            strings.TrimSpace(body.Note),
		})
		_, aErr := tx.Exec(ctx, `
			INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address)
			VALUES ($1, 'PRIZE_HANDOVER_UPDATED', 'TEKRON_RESULT_ENTRY', $2, $3::jsonb, $4)
		`, uid, entryID, string(metaJSON), r.RemoteAddr)
		return aErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"entryId": entryID, "prizeHandedOver": body.PrizeHandedOver})
}

func (h *Handler) getMyFeedback(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "eventId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var rating int
	var comment *string
	var createdAt time.Time
	found := false
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		qErr := tx.QueryRow(ctx, `
			SELECT rating, comment, created_at FROM event_feedback WHERE event_id = $1 AND user_id = $2
		`, eventID, uid).Scan(&rating, &comment, &createdAt)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return nil
		}
		if qErr != nil {
			return qErr
		}
		found = true
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if !found {
		httputil.WriteJSON(w, http.StatusOK, map[string]any{"submitted": false})
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"submitted": true,
		"rating":    rating,
		"comment":   comment,
		"createdAt": createdAt,
	})
}

func (h *Handler) submitFeedback(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "eventId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Rating  int    `json:"rating"`
		Comment string `json:"comment"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	if body.Rating < 1 || body.Rating > 5 {
		httputil.HandleError(w, httputil.BadRequest("rating must be between 1 and 5"))
		return
	}
	comment := strings.TrimSpace(body.Comment)
	if len(comment) > 1000 {
		httputil.HandleError(w, httputil.BadRequest("comment must be at most 1000 characters"))
		return
	}

	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var checkedIn bool
		if qErr := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM check_ins ci
				JOIN event_registrations r ON r.id = ci.registration_id
				WHERE ci.event_id = $1 AND ci.user_id = $2 AND r.registration_status = 'REGISTERED'
			)
		`, eventID, uid).Scan(&checkedIn); qErr != nil {
			return qErr
		}
		if !checkedIn {
			return httputil.Forbidden("Only checked-in registered participants can submit feedback")
		}
		tag, iErr := tx.Exec(ctx, `
			INSERT INTO event_feedback (event_id, user_id, rating, comment)
			VALUES ($1, $2, $3, NULLIF($4, ''))
			ON CONFLICT (event_id, user_id) DO NOTHING
		`, eventID, uid, body.Rating, comment)
		if iErr != nil {
			return iErr
		}
		if tag.RowsAffected() == 0 {
			return httputil.Conflict("FEEDBACK_ALREADY_SUBMITTED", "Feedback has already been submitted for this event")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"submitted": true, "rating": body.Rating})
}
