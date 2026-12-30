// Package tekronresults implements Tekron draft/published results, points ledger, and leaderboards.
package tekronresults

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/notifications"
)

type cacheEntry struct {
	expiresAt time.Time
	payload   []byte
}

// Handler serves Tekron results, points, and leaderboard endpoints.
type Handler struct {
	pool *database.AppPool

	mu    sync.RWMutex
	cache map[string]cacheEntry
}

// NewHandler constructs a tekronresults Handler.
func NewHandler(pool *database.AppPool) *Handler {
	return &Handler{
		pool:  pool,
		cache: make(map[string]cacheEntry, 8),
	}
}

// MountRoutes mounts public and staff result/leaderboard routes under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	r.Get("/fests/{slug}/leaderboard/people", h.peopleLeaderboard)
	r.Get("/fests/{slug}/leaderboard/colleges", h.collegesLeaderboard)
	r.Get("/fests/{slug}/events/{eventSlug}/results", h.publicEventResults)
	r.With(authn).Get("/me/points", h.myPoints)
	r.With(authn).Get("/me/feedback/{eventId}", h.getMyFeedback)
	r.With(authn).Post("/me/feedback/{eventId}", h.submitFeedback)
	r.With(authn).Get("/staff/events/{id}/results", h.getStaffEventResults)
	r.With(authn).Put("/staff/events/{id}/results/{kind}", h.saveDraft)
	r.With(authn).Post("/staff/events/{id}/results/{kind}/publish", h.publishResult)
	r.With(authn).Post("/staff/events/{id}/results/{kind}/withdraw", h.withdrawResult)
	r.With(authn).Patch("/staff/events/{id}/results/entries/{entryId}/handover", h.updatePrizeHandover)
	r.With(authn).Post("/staff/points/adjust", h.adjustPoints)
}

func (h *Handler) peopleLeaderboard(w http.ResponseWriter, r *http.Request) {
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	cacheKey := "people:" + slug
	h.mu.RLock()
	cached, ok := h.cache[cacheKey]
	h.mu.RUnlock()
	if ok && time.Now().Before(cached.expiresAt) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "public, max-age=30")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(cached.payload)
		return
	}

	ctx := r.Context()
	rows := make([]sqlc.ListFestLeaderboardPeopleRow, 0, 100)
	err := database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, slug)
		if errors.Is(fErr, pgx.ErrNoRows) {
			return httputil.NotFound("Fest not found")
		}
		if fErr != nil {
			return fErr
		}
		r, err := tx.Query(ctx, `SELECT * FROM public.tekron_public_scores($1) ORDER BY total_points DESC,events_entered DESC,full_name,user_id LIMIT 100`, f.ID)
		if err != nil {
			return err
		}
		defer r.Close()
		for r.Next() {
			var item sqlc.ListFestLeaderboardPeopleRow
			if err := r.Scan(&item.UserID, &item.FullName, &item.OrganisationName, &item.IsInternal, &item.TotalPoints, &item.EventsEntered); err != nil {
				return err
			}
			rows = append(rows, item)
		}
		return r.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	payload, mErr := json.Marshal(map[string]any{"people": rows})
	if mErr != nil {
		httputil.HandleError(w, mErr)
		return
	}
	h.mu.Lock()
	h.cache[cacheKey] = cacheEntry{expiresAt: time.Now().Add(30 * time.Second), payload: payload}
	h.mu.Unlock()

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=30")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(payload)
}

func (h *Handler) collegesLeaderboard(w http.ResponseWriter, r *http.Request) {
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	ctx := r.Context()
	type collegeRow struct {
		OrganisationName string `json:"organisationName"`
		TotalPoints      int64  `json:"totalPoints"`
		Participants     int64  `json:"participants"`
	}
	out := make([]collegeRow, 0, 32)
	err := database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, q *sqlc.Queries) error {
		f, fErr := q.GetFestBySlug(ctx, slug)
		if errors.Is(fErr, pgx.ErrNoRows) {
			return httputil.NotFound("Fest not found")
		}
		if fErr != nil {
			return fErr
		}
		rows, qErr := tx.Query(ctx, `
			SELECT organisation_name,sum(total_points)::bigint,count(*) FROM public.tekron_public_scores($1)
            GROUP BY organisation_name ORDER BY 2 DESC,3 DESC,1
            LIMIT 100
		`, f.ID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var item collegeRow
			if sErr := rows.Scan(&item.OrganisationName, &item.TotalPoints, &item.Participants); sErr != nil {
				return sErr
			}
			out = append(out, item)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"colleges": out})
}

func (h *Handler) myPoints(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	type entry struct {
		EventID    uuid.UUID `json:"eventId"`
		EventTitle string    `json:"eventTitle"`
		Source     string    `json:"source"`
		Points     int       `json:"points"`
		Reason     *string   `json:"reason"`
	}
	entries := make([]entry, 0, 16)
	var total int64
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		rows, qErr := tx.Query(ctx, `
			SELECT pl.event_id, e.title, pl.source::text, pl.points, pl.reason
			FROM points_ledger pl
			JOIN events e ON e.id = pl.event_id
			WHERE pl.user_id = $1
			ORDER BY pl.created_at DESC
		`, uid)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var item entry
			if sErr := rows.Scan(&item.EventID, &item.EventTitle, &item.Source, &item.Points, &item.Reason); sErr != nil {
				return sErr
			}
			total += int64(item.Points)
			entries = append(entries, item)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"totalPoints": total, "entries": entries})
}

func (h *Handler) requireEventPublisher(ctx context.Context, tx pgx.Tx, userID, eventID uuid.UUID) error {
	var allowed bool
	err := tx.QueryRow(ctx, "SELECT public.tekron_event_lead($1) AND public.current_user_id()=$2", eventID, userID).Scan(&allowed)
	if err != nil {
		return err
	}
	if !allowed {
		return httputil.Forbidden("Result publishing permission required")
	}
	return nil
}

func (h *Handler) saveDraft(w http.ResponseWriter, r *http.Request) {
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
		Revision string `json:"revision"`
		Entries  []struct {
			Placement *int    `json:"placement"`
			Label     *string `json:"label"`
			UserID    *string `json:"userId"`
			TeamID    *string `json:"teamId"`
			Points    int     `json:"points"`
			PrizeNote *string `json:"prizeNote"`
		} `json:"entries"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}

	ctx := r.Context()
	var resultID uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if pErr := h.requireEventPublisher(ctx, tx, uid, eventID); pErr != nil {
			return pErr
		}
		if qErr := tx.QueryRow(ctx, `
			INSERT INTO fest_results (event_id, kind, status, version)
			VALUES ($1, $2::"FestResultKind", 'DRAFT', 1)
			ON CONFLICT (event_id, kind, version) DO UPDATE SET updated_at = NOW(),status='DRAFT',published_at=NULL,published_by=NULL WHERE fest_results.status<>'PUBLISHED' AND ($3::text='' OR fest_results.xmin::text=$3)
			RETURNING id
		`, eventID, kind, body.Revision).Scan(&resultID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.Conflict("RESULT_PUBLISHED", "Results changed or were published. Reload this draft before editing.")
			}
			return qErr
		}
		var hackathon bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM hackathon_campuses WHERE event_id=$1)`, eventID).Scan(&hackathon); err != nil {
			return err
		}
		if hackathon {
			var same bool
			entries, err := json.Marshal(body.Entries)
			if err != nil {
				return err
			}
			if err := tx.QueryRow(ctx, `SELECT NOT EXISTS(
(SELECT fre.team_id,fre.placement,fre.points_awarded FROM fest_result_entries fre WHERE fre.result_id=$1
EXCEPT ALL SELECT (x->>'teamId')::uuid,(x->>'placement')::int,(x->>'points')::int FROM jsonb_array_elements($2::jsonb) x)
UNION ALL
(SELECT (x->>'teamId')::uuid,(x->>'placement')::int,(x->>'points')::int FROM jsonb_array_elements($2::jsonb) x
EXCEPT ALL SELECT fre.team_id,fre.placement,fre.points_awarded FROM fest_result_entries fre WHERE fre.result_id=$1))`, resultID, entries).Scan(&same); err != nil {
				return err
			}
			if !same {
				return httputil.Conflict("PROMOTION_REQUIRED", "Promote the latest hackathon ranking before publishing. Teams, ranks and points are set by judging.")
			}
		}
		if _, dErr := tx.Exec(ctx, `DELETE FROM fest_result_entries WHERE result_id = $1`, resultID); dErr != nil {
			return dErr
		}
		if len(body.Entries) == 0 {
			return httputil.BadRequest("At least one result entry is required")
		}
		var campusID *uuid.UUID
		if cErr := tx.QueryRow(ctx, `SELECT id FROM hackathon_campuses WHERE event_id = $1`, eventID).Scan(&campusID); cErr != nil && !errors.Is(cErr, pgx.ErrNoRows) {
			return cErr
		}
		hackathonShortlist := campusID != nil && kind == "SHORTLIST"

		for _, entry := range body.Entries {
			if (entry.UserID != nil && *entry.UserID != "") == (entry.TeamID != nil && *entry.TeamID != "") || entry.Points < 0 {
				return httputil.BadRequest("Choose one participant or team and non-negative points")
			}
			var uID, tID pgtype.UUID
			if entry.UserID != nil && *entry.UserID != "" {
				parsed, pErr := uuid.Parse(*entry.UserID)
				if pErr != nil {
					return httputil.BadRequest("Invalid entry userId")
				}
				if !hackathonShortlist {
					var checkedIn bool
					if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM public.tekron_result_attendees($1) WHERE user_id=$2)`, eventID, parsed).Scan(&checkedIn); err != nil {
						return err
					}
					if !checkedIn {
						return httputil.Conflict("NOT_CHECKED_IN", "Only checked-in participants can be named in results")
					}
				}
				uID = pgtype.UUID{Bytes: parsed, Valid: true}
			}
			if entry.TeamID != nil && *entry.TeamID != "" {
				parsed, pErr := uuid.Parse(*entry.TeamID)
				if pErr != nil {
					return httputil.BadRequest("Invalid entry teamId")
				}
				if !hackathonShortlist {
					var teamCheckedIn bool
					if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM public.tekron_result_attendees($1) WHERE team_id=$2)`, eventID, parsed).Scan(&teamCheckedIn); err != nil {
						return err
					}
					if !teamCheckedIn {
						return httputil.Conflict("NOT_CHECKED_IN", "Team has no checked-in members")
					}
				}
				tID = pgtype.UUID{Bytes: parsed, Valid: true}
			}
			if _, iErr := tx.Exec(ctx, `
				INSERT INTO fest_result_entries (result_id, placement, label, user_id, team_id, points_awarded, prize_note)
				VALUES ($1, $2, $3, $4, $5, $6, $7)
			`, resultID, entry.Placement, entry.Label, uID, tID, entry.Points, entry.PrizeNote); iErr != nil {
				return iErr
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"resultId": resultID, "status": "DRAFT"})
}

func (h *Handler) publishResult(w http.ResponseWriter, r *http.Request) {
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

	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if pErr := h.requireEventPublisher(ctx, tx, uid, eventID); pErr != nil {
			return pErr
		}
		var resultID uuid.UUID
		var campusID *uuid.UUID
		if err := tx.QueryRow(ctx, `SELECT (SELECT id FROM hackathon_campuses WHERE event_id=$1)`, eventID).Scan(&campusID); err != nil {
			return err
		}
		hackathonShortlist := campusID != nil && kind == "SHORTLIST"
		if campusID != nil {
			round := "ROUND_2_FINAL"
			if hackathonShortlist {
				round = "ROUND_1_PPT"
			}
			if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text,6))", campusID.String()+round); err != nil {
				return err
			}
		}
		if rev := r.Header.Get("If-Match"); rev != "" {
			var current string
			err := tx.QueryRow(ctx, `SELECT xmin::text FROM fest_results WHERE event_id=$1 AND kind=$2 AND status='DRAFT' FOR UPDATE`, eventID, kind).Scan(&current)
			if errors.Is(err, pgx.ErrNoRows) || err == nil && current != strings.Trim(rev, `"`) {
				return httputil.Conflict("STALE_RESULT", "Draft changed. Reload before publishing.")
			}
			if err != nil {
				return err
			}
		}
		if qErr := tx.QueryRow(ctx, `
			UPDATE fest_results
			SET status = 'PUBLISHED', published_by = $3, published_at = NOW(), updated_at = NOW()
			WHERE event_id = $1 AND kind = $2::"FestResultKind" AND status='DRAFT'
			RETURNING id
		`, eventID, kind, uid).Scan(&resultID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Result draft not found")
			}
			var constraint *pgconn.PgError
			if campusID != nil && errors.As(qErr, &constraint) && constraint.Code == "23514" {
				return httputil.Conflict("INVALID_HACKATHON_RESULT", "Check eligibility, finish all reviews and promote the latest rankings before publishing")
			}
			return qErr
		}
		if !hackathonShortlist {
			if _, err := tx.Exec(ctx, "SELECT public.tekron_lock_result_attendance($1)", resultID); err != nil {
				return fmt.Errorf("lock winning registrations: %w", err)
			}
			var invalid bool
			if err := tx.QueryRow(ctx, `WITH winners AS (
          SELECT e.id,a.user_id FROM fest_result_entries e LEFT JOIN public.tekron_result_attendees($1) a
          ON a.user_id=e.user_id OR a.team_id=e.team_id WHERE e.result_id=$2)
          SELECT count(*)=0 OR count(*)<>count(DISTINCT user_id) FROM winners`, eventID, resultID).Scan(&invalid); err != nil {
				return err
			}
			if invalid {
				return httputil.Conflict("INVALID_WINNERS", "Check attendance and remove duplicate winners")
			}
		}
		if kind == "FINAL" {
			if _, err := tx.Exec(ctx, "SELECT public.tekron_apply_final($1,$2)", resultID, "Superseded by updated final results"); err != nil {
				return err
			}
		}
		metaJSON, err := json.Marshal(map[string]any{"eventId": eventID, "kind": kind, "resultId": resultID})
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address)
			VALUES ($1, 'RESULT_PUBLISHED', 'TEKRON_RESULT', $2, $3::jsonb, $4)
		`, uid, resultID, string(metaJSON), r.RemoteAddr); err != nil {
			return err
		}

		var eventTitle string
		if tErr := tx.QueryRow(ctx, `SELECT title FROM events WHERE id = $1`, eventID).Scan(&eventTitle); tErr != nil {
			eventTitle = "your event"
		}
		rows, rErr := tx.Query(ctx, `
			SELECT DISTINCT user_id FROM event_registrations
			WHERE event_id = $1 AND registration_status = 'REGISTERED' AND deleted_at IS NULL
		`, eventID)
		if rErr != nil {
			return fmt.Errorf("query result recipients: %w", rErr)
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
		for _, recipientID := range recipientIDs {
			if nErr := notifications.Enqueue(ctx, tx, notifications.EnqueueParams{
				UserID:            recipientID,
				Type:              "RESULTS_PUBLISHED",
				Title:             fmt.Sprintf("Results published: %s", eventTitle),
				Body:              "Official results are now live. Check your placement and points.",
				PreferenceGate:    "push_enabled",
				Priority:          "HIGH",
				IdempotencyString: fmt.Sprintf("RESULTS:%s:%s", resultID, recipientID),
				Metadata: map[string]any{
					"screen": "EventResults",
					"entity_ids": map[string]any{
						"event_id":  eventID.String(),
						"result_id": resultID.String(),
					},
					"routing": map[string]any{
						"fallback": "/tekron/me",
					},
				},
			}); nErr != nil {
				return fmt.Errorf("enqueue result notification: %w", nErr)
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.mu.Lock()
	h.cache = make(map[string]cacheEntry, 8)
	h.mu.Unlock()
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"published": true, "kind": kind})
}

func (h *Handler) adjustPoints(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		EventID string `json:"eventId"`
		UserID  string `json:"userId"`
		Points  int    `json:"points"`
		Reason  string `json:"reason"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	evID, eErr := uuid.Parse(body.EventID)
	targetUID, uErr := uuid.Parse(body.UserID)
	if eErr != nil || uErr != nil || strings.TrimSpace(body.Reason) == "" {
		httputil.HandleError(w, httputil.BadRequest("eventId, userId, and reason are required"))
		return
	}

	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		var festID pgtype.UUID
		if qErr := tx.QueryRow(ctx, `SELECT fest_id FROM events WHERE id = $1 AND deleted_at IS NULL`, evID).Scan(&festID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Event not found")
			}
			return qErr
		}
		if !festID.Valid {
			return httputil.NotFound("Tekron event not found")
		}

		u, qErr := q.GetUserByID(ctx, uid)
		if qErr != nil {
			return qErr
		}
		if u.GlobalRole != sqlc.GlobalRolePLATFORMADMIN {
			var isSRC bool
			if qErr := tx.QueryRow(ctx, `
				SELECT EXISTS (
					SELECT 1 FROM fest_members
					WHERE user_id = $1 AND fest_id = $2
					  AND fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR')
					  AND active = true
				)
			`, uid, uuid.UUID(festID.Bytes)).Scan(&isSRC); qErr != nil {
				return qErr
			}
			if !isSRC {
				return httputil.Forbidden("SRC role required to adjust points")
			}
		}

		var prevPoints int
		var hadPrev bool
		if qErr := tx.QueryRow(ctx, `
			SELECT points FROM points_ledger
			WHERE event_id = $1 AND user_id = $2 AND source = 'ADJUSTMENT'
		`, evID, targetUID).Scan(&prevPoints); qErr == nil {
			hadPrev = true
		} else if !errors.Is(qErr, pgx.ErrNoRows) {
			return qErr
		}

		reason := strings.TrimSpace(body.Reason)
		var newPoints int
		if qErr := tx.QueryRow(ctx, `
			INSERT INTO points_ledger (id, event_id, user_id, source, points, reason)
			VALUES (gen_random_uuid(), $1, $2, 'ADJUSTMENT', $3, $4)
			ON CONFLICT (event_id, user_id, source) DO UPDATE
			SET points = points_ledger.points + EXCLUDED.points, reason = EXCLUDED.reason
			RETURNING points
		`, evID, targetUID, body.Points, reason).Scan(&newPoints); qErr != nil {
			return qErr
		}

		var prevStateJSON string
		if hadPrev {
			prevBytes, _ := json.Marshal(map[string]any{
				"eventId": evID,
				"userId":  targetUID,
				"points":  prevPoints,
			})
			prevStateJSON = string(prevBytes)
		} else {
			prevStateJSON = "{}"
		}
		newBytes, _ := json.Marshal(map[string]any{
			"festId":         uuid.UUID(festID.Bytes),
			"eventId":        evID,
			"userId":         targetUID,
			"delta":          body.Points,
			"previousPoints": prevPoints,
			"newPoints":      newPoints,
			"reason":         reason,
		})
		_, execErr := tx.Exec(ctx, `
			INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, ip_address)
			VALUES ($1, 'POINTS_ADJUSTED', 'TEKRON_POINTS', $2, $3::jsonb, $4::jsonb, $5)
		`, uid, evID, prevStateJSON, string(newBytes), r.RemoteAddr)
		return execErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.mu.Lock()
	h.cache = make(map[string]cacheEntry, 8)
	h.mu.Unlock()
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"adjusted": true})
}
