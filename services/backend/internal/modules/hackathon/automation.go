package hackathon

import (
	"errors"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

type automationState struct {
	EditionID   uuid.UUID  `json:"editionId"`
	Status      string     `json:"status"`
	AutoAdvance bool       `json:"autoAdvance"`
	NextStep    string     `json:"nextStep"`
	NextStepAt  *time.Time `json:"nextStepAt"`
	ServerTime  time.Time  `json:"serverTime"`
}

func computeNextAutomationStep(now time.Time, status string, autoAdvance bool, regOpens, regCloses, r1Opens, r1Closes, r1EvalOpens, hackStart, hackEnd *time.Time) (string, *time.Time) {
	if status != "ACTIVE" {
		return "Activate edition to start automatic scheduling", nil
	}
	if !autoAdvance {
		return "Automation paused by organizer", nil
	}
	steps := []struct {
		label string
		at    *time.Time
	}{
		{"Registration opens", regOpens},
		{"Registration closes", regCloses},
		{"Round 1 PPT submission opens", r1Opens},
		{"Round 1 PPT submission closes & locks", r1Closes},
		{"Round 1 evaluation opens", r1EvalOpens},
		{"Scheduled build start after briefing confirmation", hackStart},
		{"Scheduled final deadline, subject to draft extensions", hackEnd},
	}
	for _, s := range steps {
		if s.at != nil && s.at.After(now) {
			return s.label, s.at
		}
	}
	return "All scheduled phases reached", nil
}

func (h *Handler) getAutomation(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	editionID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	now := time.Now().UTC()
	out := automationState{EditionID: editionID, ServerTime: now}
	err = database.WithUserContextReadOnlyTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		var regOpens, regCloses, r1Opens, r1Closes, r1EvalOpens, hackStart, hackEnd *time.Time
		if qErr := tx.QueryRow(ctx, `
			SELECT e.fest_id, e.status, e.auto_advance,
			       e.reg_opens_at, e.reg_closes_at, e.r1_opens_at, e.r1_closes_at, e.r1_eval_opens_at,
			       MIN(c.hackathon_starts_at), MAX(least(c.hackathon_ends_at,c.hackathon_starts_at+interval '510 minutes',
                   CASE WHEN c.current_phase IN ('HACKING','FINAL_SUBMISSION') THEN c.phase_ends_at END))
			FROM hackathon_editions e
			LEFT JOIN hackathon_campuses c ON c.edition_id = e.id
                AND public.hackathon_scope(c.id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR'])
			WHERE e.id = $1
			GROUP BY e.id
		`, editionID).Scan(
			&festID, &out.Status, &out.AutoAdvance,
			&regOpens, &regCloses, &r1Opens, &r1Closes, &r1EvalOpens,
			&hackStart, &hackEnd,
		); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Hackathon edition not found")
			}
			return qErr
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !festauthz.CapabilitySnapshot(subj, festID)[string(festauthz.CapHackathonViewSubmits)] &&
			!festauthz.Allow(subj, festauthz.CapFestOps, festauthz.Target{FestID: festID}) {
			return httputil.Forbidden("Hackathon organizer access required")
		}
		out.NextStep, out.NextStepAt = computeNextAutomationStep(
			now, out.Status, out.AutoAdvance,
			regOpens, regCloses, r1Opens, r1Closes, r1EvalOpens, hackStart, hackEnd,
		)
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httputil.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) updateAutomation(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	editionID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		AutoAdvance bool `json:"autoAdvance"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		var prev bool
		if qErr := tx.QueryRow(ctx, `SELECT fest_id, auto_advance FROM hackathon_editions WHERE id = $1 FOR UPDATE`, editionID).Scan(&festID, &prev); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Hackathon edition not found")
			}
			return qErr
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !festauthz.Allow(subj, festauthz.CapFestOps, festauthz.Target{FestID: festID}) {
			return httputil.Forbidden("SRC access required to toggle automation")
		}
		if _, uErr := tx.Exec(ctx, `UPDATE hackathon_editions SET auto_advance = $2, updated_at = now() WHERE id = $1`, editionID, body.AutoAdvance); uErr != nil {
			return uErr
		}
		_, aErr := tx.Exec(ctx, `
			INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state)
			VALUES ($1, 'HACKATHON_AUTOMATION_TOGGLED', 'HACKATHON_EDITION', $2,
			        jsonb_build_object('autoAdvance', $3::boolean),
			        jsonb_build_object('autoAdvance', $4::boolean))
		`, uid, editionID, prev, body.AutoAdvance)
		return aErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.getAutomation(w, r)
}
