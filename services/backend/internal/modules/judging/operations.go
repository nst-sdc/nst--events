package judging

import (
	"context"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

func promotionSeats(round string, requested, limit, direct int) (int, error) {
	if round == Round2Final && requested == 1 {
		return 1, nil
	}
	if round == Round1PPT && requested <= limit && requested > direct && direct >= 0 && direct <= 1 {
		return requested - direct, nil
	}
	return 0, httputil.BadRequest("Choose one final winner or a shortlist within campus capacity including the direct entry")
}

type reviewCoverage struct {
	TeamID       uuid.UUID  `json:"teamId"`
	TeamName     string     `json:"teamName"`
	Judge        string     `json:"judge"`
	Status       string     `json:"status"`
	EvaluationID *uuid.UUID `json:"evaluationId"`
}

func loadCoverage(ctx context.Context, tx pgx.Tx, campus uuid.UUID, round string) ([]reviewCoverage, error) {
	rows, err := tx.Query(ctx, `SELECT s.team_id,t.name,coalesce(u.full_name,'Unassigned'),
CASE WHEN j.id IS NULL THEN 'UNASSIGNED' WHEN NOT public.hackathon_valid_review(j.assignment_id) THEN 'COI_PENDING' ELSE j.status END,
v.id FROM hackathon_submissions s JOIN teams t ON t.id=s.team_id
LEFT JOIN hackathon_judge_team_assignments j ON s.team_id=j.team_id AND s.round=j.round AND NOT j.excluded_due_to_coi AND public.hackathon_active_judge(j.assignment_id)
LEFT JOIN users u ON u.id=j.judge_user_id
LEFT JOIN hackathon_evaluations v ON v.team_id=s.team_id AND v.round=s.round AND v.judge_user_id=j.judge_user_id AND v.status='SUBMITTED'
WHERE s.campus_id=$1 AND s.round=$2 AND s.status IN ('SUBMITTED','LOCKED','LATE') ORDER BY t.name,u.full_name`, campus, round)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]reviewCoverage, 0, 32)
	for rows.Next() {
		var it reviewCoverage
		if err := rows.Scan(&it.TeamID, &it.TeamName, &it.Judge, &it.Status, &it.EvaluationID); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (h *Handler) offerReserve(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	edition, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	campus, err := httputil.ParseUUIDParam(r, "campusId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		ReleasedTeamID uuid.UUID  `json:"releasedTeamId"`
		Until          time.Time  `json:"until"`
		TieTeam        *uuid.UUID `json:"tieTeam"`
		TieReason      string     `json:"tieReason"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var invited TeamAggregate
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var fest uuid.UUID
		if err := tx.QueryRow(ctx, `SELECT fest_id FROM hackathon_editions WHERE id=$1`, edition).Scan(&fest); err != nil {
			return err
		}
		if err := h.requireCap(ctx, tx, uid, fest, nil, festauthz.CapHackathonManageEdition); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text,4))`, campus.String()); err != nil {
			return err
		}
		// Consuming exactly one release makes retries safe even when multiple seats are open.
		tag, err := tx.Exec(ctx, `UPDATE hackathon_team_meta m SET track_status='WAITLISTED',updated_at=now()
FROM hackathon_campuses c JOIN hackathon_editions e ON c.edition_id=e.id
WHERE m.team_id=$1 AND m.campus_id=c.id AND c.id=$2 AND e.id=$3 AND e.status='ACTIVE' AND c.current_phase='SHORTLISTED'
AND $4::timestamptz>clock_timestamp() AND $4<c.hackathon_starts_at
AND EXISTS(SELECT FROM fest_results WHERE event_id=c.event_id AND status='PUBLISHED' AND kind='SHORTLIST')
AND (m.track_status='R2_DECLINED' OR (m.track_status IN ('SHORTLISTED','BYPASSED_DIRECT') AND coalesce(m.reserve_until,e.r2_confirm_by)<=clock_timestamp()))`, body.ReleasedTeamID, campus, edition, body.Until)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return httputil.Conflict("SEAT_UNAVAILABLE", "Choose a declined or expired invitation and a future deadline before the build")
		}
		ranked, _, _, err := h.computeCampusLeaderboard(ctx, tx, campus, Round1PPT)
		if err != nil {
			return err
		}
		var available []uuid.UUID
		if err := tx.QueryRow(ctx, `SELECT ARRAY(SELECT m.team_id FROM hackathon_team_meta m JOIN hackathon_editions e ON e.id=m.edition_id WHERE m.campus_id=$1 AND m.track_status='R1_SUBMITTED' AND m.direct_entry_approved_at IS NULL AND (SELECT count(*) FROM public.hackathon_roster(m.team_id)) BETWEEN e.team_min AND e.team_max)`, campus).Scan(&available); err != nil {
			return err
		}
		eligible := make(map[uuid.UUID]bool, len(available))
		for _, id := range available {
			eligible[id] = true
		}
		pool := make([]TeamAggregate, 0, len(available))
		for _, team := range ranked {
			if eligible[team.TeamID] {
				pool = append(pool, team)
			}
		}
		var choices []uuid.UUID
		if body.TieTeam != nil {
			choices = []uuid.UUID{*body.TieTeam}
		}
		if len(pool) > 0 {
			firstRank := pool[0].Rank
			for i := range pool {
				if pool[i].Rank != firstRank {
					break
				}
				pool[i].Rank = 1
			}
		}
		pick, err := pickWithDecision(pool, 1, choices, body.TieReason)
		if err != nil {
			return httputil.Conflict("RESERVE_UNAVAILABLE", err.Error())
		}
		invited = pick[0]
		if _, err := tx.Exec(ctx, `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,new_state) VALUES($1,'HACKATHON_RESERVE','TEAM',$2,jsonb_build_object('releasedTeam',$3::uuid,'deadline',$4::timestamptz,'tieReason',$5::text))`, uid, invited.TeamID, body.ReleasedTeamID, body.Until, body.TieReason); err != nil {
			return err
		}
		tag, err = tx.Exec(ctx, `UPDATE hackathon_team_meta SET track_status='SHORTLISTED',reserve_until=$2,updated_at=now() WHERE team_id=$1 AND track_status='R1_SUBMITTED'`, invited.TeamID, body.Until)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return httputil.Conflict("STALE_RESERVE", "Refresh the roster")
		}
		_, err = tx.Exec(ctx, `INSERT INTO notifications(id,user_id,title,body,type,metadata,idempotency_key)
SELECT gen_random_uuid(),r.user_id,'A Round 2 seat is available','Your leader can RSVP until '||to_char($2::timestamptz AT TIME ZONE 'Asia/Kolkata','DD Mon HH24:MI')||' IST','TEKRON_HACKATHON',
jsonb_build_object('schema_version',1,'routing',jsonb_build_object('target','/tekron/hackathon/me?edition='||e.slug)),
'reserve:'||$1::uuid::text||':'||r.user_id::text||':'||$2::timestamptz::text FROM public.hackathon_roster($1) r JOIN hackathon_editions e ON e.id=$3`, invited.TeamID, body.Until, edition)
		return err
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, invited)
}
