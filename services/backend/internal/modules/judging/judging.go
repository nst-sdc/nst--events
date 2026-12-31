package judging

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

// Handler serves /v1/staff/judging/* and /v1/judging/*.
type Handler struct {
	pool *database.AppPool
}

// NewHandler constructs a judging Handler.
func NewHandler(pool *database.AppPool) *Handler {
	return &Handler{pool: pool}
}

// MountRoutes mounts judging, rubric, COI, scoring, and promotion routes under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	// Organizer setup & leaderboard
	r.With(authn).Get("/staff/hackathons/{id}/rubrics/{round}", h.getRubric)
	r.With(authn).Put("/staff/hackathons/{id}/rubrics/{round}", h.upsertRubric)
	r.With(authn).Post("/staff/hackathons/{id}/campuses/{campusId}/judges", h.assignJudge)
	r.With(authn).Post("/staff/hackathons/{id}/assign-r1-cross-campus", h.assignTeams)
	r.With(authn).Post("/staff/hackathons/{id}/campuses/{campusId}/reserve", h.offerReserve)
	r.With(authn).Post("/staff/hackathons/{id}/assign-teams/{round}", h.assignTeams)
	r.With(authn).Get("/staff/judging/leaderboard", h.getLeaderboard)
	r.With(authn).Post("/staff/judging/leaderboard/promote", h.promoteToFestResults)
	r.With(authn).Post("/staff/judging/evaluations/{evalId}/reopen", h.reopenEvaluation)

	// Judge workflow (COI gate, queue, per-field atomic save, submit)
	r.With(authn).Get("/judging/my-assignments", h.myJudgeAssignments)
	r.With(authn).Post("/judging/assignments/{id}/coi", h.declareCOI)
	r.With(authn).Get("/judging/queue", h.getJudgeQueue)
	r.With(authn).Patch("/judging/evaluations/{teamId}/{round}/field", h.saveEvaluationField)
	r.With(authn).Post("/judging/evaluations/{teamId}/{round}/submit", h.submitEvaluation)
}

func (h *Handler) requireCap(ctx context.Context, tx pgx.Tx, userID, festID uuid.UUID, deptID *uuid.UUID, capability festauthz.Capability) error {
	subj, err := festauthz.LoadSubject(ctx, tx, userID)
	if err != nil {
		return err
	}
	if !festauthz.Allow(subj, capability, festauthz.Target{FestID: festID, DepartmentID: deptID}) {
		return httputil.Forbidden("Insufficient judging permissions")
	}
	return nil
}

// ReadRubric loads the rubric for an edition and round, falling back to the default definition.
func ReadRubric(ctx context.Context, tx pgx.Tx, editionID uuid.UUID, round string) (RubricDef, error) {
	var rub RubricDef
	err := tx.QueryRow(ctx, `
		SELECT id, round, name, eligibility_rule, eligibility_short, max_score, total_marks, tie_break_keys
		FROM hackathon_rubrics WHERE edition_id = $1 AND round = $2
	`, editionID, round).Scan(&rub.ID, &rub.Round, &rub.Name, &rub.EligibilityRule, &rub.EligibilityShort, &rub.MaxScore, &rub.TotalMarks, &rub.TieBreakKeys)
	if errors.Is(err, pgx.ErrNoRows) {
		def := DefaultRubric(round)
		return def, nil
	}
	if err != nil {
		return rub, err
	}
	rows, qErr := tx.Query(ctx, `
		SELECT code, label, description, level_descriptions, weight_pct, sort_order
		FROM hackathon_rubric_criteria WHERE rubric_id = $1 ORDER BY sort_order ASC, code ASC
	`, rub.ID)
	if qErr != nil {
		return rub, qErr
	}
	defer rows.Close()
	rub.Criteria = make([]CriterionDef, 0, 6)
	for rows.Next() {
		var c CriterionDef
		if sErr := rows.Scan(&c.Code, &c.Label, &c.Description, &c.LevelDescriptions, &c.WeightPct, &c.SortOrder); sErr != nil {
			return rub, sErr
		}
		rub.Criteria = append(rub.Criteria, c)
	}
	return rub, rows.Err()
}

func (h *Handler) getRubric(w http.ResponseWriter, r *http.Request) {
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
	round := strings.ToUpper(strings.TrimSpace(chi.URLParam(r, "round")))
	if round != Round1PPT && round != Round2Final {
		httputil.HandleError(w, httputil.BadRequest("round must be ROUND_1_PPT or ROUND_2_FINAL"))
		return
	}
	ctx := r.Context()
	var rub RubricDef
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		if err := tx.QueryRow(ctx, "SELECT fest_id FROM hackathon_editions WHERE id=$1", editionID).Scan(&festID); err != nil {
			return err
		}
		if err := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); err != nil {
			return err
		}
		var rErr error
		rub, rErr = ReadRubric(ctx, tx, editionID, round)
		return rErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"rubric": rub})
}

func (h *Handler) upsertRubric(w http.ResponseWriter, r *http.Request) {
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
	round := strings.ToUpper(strings.TrimSpace(chi.URLParam(r, "round")))
	if round != Round1PPT && round != Round2Final {
		httputil.HandleError(w, httputil.BadRequest("round must be ROUND_1_PPT or ROUND_2_FINAL"))
		return
	}
	var body RubricDef
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	if err := ValidateWeights(body.Criteria); err != nil {
		httputil.HandleError(w, httputil.BadRequest(err.Error()))
		return
	}
	if body.MaxScore <= 0 || body.MaxScore > 10 {
		body.MaxScore = 5
	}
	if body.TotalMarks <= 0 {
		body.TotalMarks = 100
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		if fErr := tx.QueryRow(ctx, `SELECT fest_id FROM hackathon_editions WHERE id = $1`, editionID).Scan(&festID); fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); cErr != nil {
			return cErr
		}
		// Serialize rubric changes against the first save, before reading any criteria.
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text,5))", editionID.String()+round); err != nil {
			return err
		}
		if body.TieBreakKeys == nil {
			body.TieBreakKeys = []string{}
		}
		var rubricID uuid.UUID
		if qErr := tx.QueryRow(ctx, `
			INSERT INTO hackathon_rubrics (edition_id, round, name, eligibility_rule, eligibility_short, max_score, total_marks, tie_break_keys, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())
			ON CONFLICT (edition_id, round) DO UPDATE SET
				name = EXCLUDED.name, eligibility_rule = EXCLUDED.eligibility_rule, eligibility_short = EXCLUDED.eligibility_short,
				max_score = EXCLUDED.max_score, total_marks = EXCLUDED.total_marks, tie_break_keys = EXCLUDED.tie_break_keys, updated_at = now() WHERE NOT hackathon_rubrics.locked
			RETURNING id
		`, editionID, round, strings.TrimSpace(body.Name), body.EligibilityRule, body.EligibilityShort, body.MaxScore, body.TotalMarks, body.TieBreakKeys).Scan(&rubricID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.Conflict("RUBRIC_LOCKED", "Scoring has started")
			}
			return qErr
		}
		if _, dErr := tx.Exec(ctx, `DELETE FROM hackathon_rubric_criteria WHERE rubric_id = $1`, rubricID); dErr != nil {
			return dErr
		}
		for i, c := range body.Criteria {
			if c.LevelDescriptions == nil {
				c.LevelDescriptions = []string{}
			}
			if _, iErr := tx.Exec(ctx, `
				INSERT INTO hackathon_rubric_criteria (rubric_id, code, label, description, level_descriptions, weight_pct, sort_order)
				VALUES ($1,$2,$3,$4,$5,$6,$7)
			`, rubricID, strings.TrimSpace(c.Code), strings.TrimSpace(c.Label), strings.TrimSpace(c.Description), c.LevelDescriptions, c.WeightPct, i+1); iErr != nil {
				return iErr
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) assignJudge(w http.ResponseWriter, r *http.Request) {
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
	campusID, err := httputil.ParseUUIDParam(r, "campusId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Email    string `json:"email"`
		Round    string `json:"round"`
		IsBackup bool   `json:"isBackup"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	round := strings.ToUpper(strings.TrimSpace(body.Round))
	if round != Round1PPT && round != Round2Final {
		httputil.HandleError(w, httputil.BadRequest("round must be ROUND_1_PPT or ROUND_2_FINAL"))
		return
	}
	email := strings.ToLower(strings.TrimSpace(body.Email))
	ctx := r.Context()
	var assignmentID uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		var deptID *uuid.UUID
		if fErr := tx.QueryRow(ctx, `
			SELECT e.fest_id, ev.department_id
			FROM hackathon_campuses c
			JOIN hackathon_editions e ON e.id = c.edition_id
			JOIN events ev ON ev.id = c.event_id
			WHERE c.id = $1 AND c.edition_id = $2
		`, campusID, editionID).Scan(&festID, &deptID); fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonAssignJudges); cErr != nil {
			return cErr
		}
		var judgeUserID uuid.UUID
		if uErr := tx.QueryRow(ctx, `SELECT public.hackathon_judge_user($1,$2) WHERE public.hackathon_judge_user($1,$2) IS NOT NULL`, campusID, email).Scan(&judgeUserID); uErr != nil {
			if errors.Is(uErr, pgx.ErrNoRows) {
				return httputil.NotFound("No user found with that email — ask them to sign in once first")
			}
			return uErr
		}
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text,1))", judgeUserID.String()); err != nil {
			return err
		}
		var competing bool
		if err := tx.QueryRow(ctx, `SELECT public.hackathon_competing($1,$2)`, editionID, judgeUserID).Scan(&competing); err != nil {
			return err
		}
		if competing {
			return httputil.Conflict("JUDGE_IS_PARTICIPANT", "A participant cannot judge their edition")
		}
		if _, err := tx.Exec(ctx, `
			WITH renewed AS (UPDATE fest_members SET active=true,user_id=$3,updated_at=now()
			WHERE fest_id=$1 AND email=$2 AND fest_role='JUDGE' AND department_id IS NOT DISTINCT FROM $4::uuid RETURNING id)
			INSERT INTO fest_members(fest_id,email,user_id,fest_role,department_id)
			SELECT $1,$2,$3,'JUDGE',$4 WHERE NOT EXISTS(SELECT FROM renewed)
			ON CONFLICT(fest_id,email,fest_role,department_id) DO UPDATE SET active=true,user_id=excluded.user_id,updated_at=now()
		`, festID, email, judgeUserID, deptID); err != nil {
			return fmt.Errorf("grant judge role: %w", err)
		}
		return tx.QueryRow(ctx, `
			INSERT INTO hackathon_judge_assignments (edition_id, campus_id, round, user_id, is_backup, active, assigned_by)
			VALUES ($1,$2,$3,$4,$5,true,$6)
			ON CONFLICT (campus_id, round, user_id) DO UPDATE SET
				is_backup = EXCLUDED.is_backup, active = true
			RETURNING id
		`, editionID, campusID, round, judgeUserID, body.IsBackup, uid).Scan(&assignmentID)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"id": assignmentID})
}

func (h *Handler) assignTeams(w http.ResponseWriter, r *http.Request) {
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
	var created int
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		if fErr := tx.QueryRow(ctx, `SELECT fest_id FROM hackathon_editions WHERE id = $1`, editionID).Scan(&festID); fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); cErr != nil {
			return cErr
		}
		round := chi.URLParam(r, "round")
		if round == "" {
			round = Round1PPT
		}
		if round != Round1PPT && round != Round2Final {
			return httputil.BadRequest("Invalid judging round")
		}
		// One organizer allocates at a time. Preserve existing work and fill only
		// missing seats. Backups are eligible for a deciding third review.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text,2))`, editionID.String()); err != nil {
			return err
		}
		var campusFilter *uuid.UUID
		if raw := strings.TrimSpace(r.URL.Query().Get("campusId")); raw != "" {
			cid, pErr := uuid.Parse(raw)
			if pErr != nil {
				return httputil.BadRequest("Invalid campusId query param")
			}
			campusFilter = &cid
		}
		var missing int
		err := tx.QueryRow(ctx, `
			WITH candidates AS MATERIALIZED (
			SELECT a.* FROM hackathon_judge_assignments a WHERE a.edition_id=$1 AND a.round=$2
			AND public.hackathon_active_judge(a.id) AND NOT a.coi_has_conflict
			), teams AS (
			SELECT s.team_id,s.campus_id,
			CASE WHEN count(v.weighted_total)=2 AND max(v.weighted_total)-min(v.weighted_total)>e.third_judge_diff_threshold THEN 3 ELSE 2 END AS required,
			count(a.id) AS assigned
			FROM hackathon_submissions s JOIN hackathon_editions e ON e.id=s.edition_id
			LEFT JOIN hackathon_judge_team_assignments j ON j.team_id=s.team_id AND j.round=s.round AND NOT j.excluded_due_to_coi
			LEFT JOIN candidates a ON a.id=j.assignment_id
			LEFT JOIN hackathon_evaluations v ON v.team_id=s.team_id AND v.round=s.round AND v.judge_user_id=a.user_id AND v.status IN ('SUBMITTED','LOCKED')
			WHERE s.edition_id=$1 AND s.round=$2 AND s.status IN ('SUBMITTED','LOCKED','LATE') AND ($3::uuid IS NULL OR s.campus_id=$3)
			GROUP BY s.team_id,s.campus_id,e.third_judge_diff_threshold
			), choices AS (
			SELECT t.*,p.user_id,p.id FROM teams t CROSS JOIN LATERAL (
			SELECT DISTINCT ON (a.user_id) a.user_id,a.id FROM candidates a
			WHERE (($2='ROUND_1_PPT' AND a.campus_id<>t.campus_id AND NOT EXISTS(SELECT FROM candidates home WHERE home.user_id=a.user_id AND home.campus_id=t.campus_id))
			OR ($2='ROUND_2_FINAL' AND a.campus_id=t.campus_id))
			AND (NOT a.is_backup OR t.required=3)
			AND NOT EXISTS(SELECT FROM hackathon_judge_team_assignments old WHERE old.team_id=t.team_id AND old.round=$2 AND old.judge_user_id=a.user_id)
			ORDER BY a.user_id,a.id
			) p WHERE t.assigned<t.required
			), ranked AS (
			SELECT *,row_number() OVER(PARTITION BY team_id ORDER BY md5(team_id::text||user_id::text)) AS seat FROM choices
			), added AS (
			INSERT INTO hackathon_judge_team_assignments(assignment_id,campus_id,round,judge_user_id,team_id,is_third_judge)
			SELECT id,campus_id,$2,user_id,team_id,assigned+seat=3 FROM ranked WHERE assigned+seat<=required
			ON CONFLICT(round,judge_user_id,team_id) DO NOTHING RETURNING team_id
			)
			SELECT (SELECT count(*) FROM added),count(*) FILTER(WHERE t.assigned+(SELECT count(*) FROM added x WHERE x.team_id=t.team_id)<t.required) FROM teams t
		`, editionID, round, campusFilter).Scan(&created, &missing)
		if err != nil {
			return err
		}
		if missing > 0 {
			return httputil.Conflict("INSUFFICIENT_JUDGES", fmt.Sprintf("%d teams need more distinct eligible judges. No assignments changed.", missing))
		}

		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"assigned": created})
}

func (h *Handler) myJudgeAssignments(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	type aDTO struct {
		ID           uuid.UUID `json:"id"`
		EditionID    uuid.UUID `json:"editionId"`
		CampusID     uuid.UUID `json:"campusId"`
		CampusName   string    `json:"campusName"`
		Round        string    `json:"round"`
		COIDeclared  bool      `json:"coiDeclared"`
		COIHasConf   bool      `json:"coiHasConflict"`
		PendingCount int       `json:"pendingCount"`
		DoneCount    int       `json:"doneCount"`
	}
	items := make([]aDTO, 0, 8)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		rows, qErr := tx.Query(ctx, `
			SELECT ja.id, ja.edition_id, ja.campus_id, c.display_name, ja.round, ja.coi_declared, ja.coi_has_conflict,
			       (SELECT COUNT(*)::int FROM hackathon_judge_team_assignments jta WHERE jta.assignment_id=ja.id AND jta.status IN ('ASSIGNED','DRAFT') AND NOT jta.excluded_due_to_coi),
			       (SELECT COUNT(*)::int FROM hackathon_judge_team_assignments jta WHERE jta.assignment_id=ja.id AND jta.status IN ('SUBMITTED','LOCKED'))
			FROM hackathon_judge_assignments ja
			JOIN hackathon_campuses c ON c.id = ja.campus_id
			WHERE ja.user_id = $1 AND public.hackathon_active_judge(ja.id)
			ORDER BY ja.round ASC, c.sort_order ASC
		`, uid)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var it aDTO
			if sErr := rows.Scan(&it.ID, &it.EditionID, &it.CampusID, &it.CampusName, &it.Round, &it.COIDeclared, &it.COIHasConf, &it.PendingCount, &it.DoneCount); sErr != nil {
				return sErr
			}
			items = append(items, it)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"assignments": items})
}

func (h *Handler) declareCOI(w http.ResponseWriter, r *http.Request) {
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
		HasConflict bool   `json:"hasConflict"`
		Note        string `json:"note"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		// Serialize a conflict with seat allocation so no later assignment can slip through.
		if body.HasConflict {
			if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended(edition_id::text,2))
    FROM hackathon_judge_assignments WHERE id=$1 AND user_id=$2`, id, uid); err != nil {
				return err
			}
		}
		tag, uErr := tx.Exec(ctx, `
			UPDATE hackathon_judge_assignments
			SET coi_declared = true, coi_has_conflict = $3, coi_note = $4, coi_declared_at = now()
			WHERE id = $1 AND user_id = $2 AND public.hackathon_active_judge(id) AND NOT coi_declared
		`, id, uid, body.HasConflict, strings.TrimSpace(body.Note))
		if uErr != nil {
			return uErr
		}
		if tag.RowsAffected() == 0 {
			return httputil.NotFound("Judge assignment not found")
		}
		if body.HasConflict {
			_, err := tx.Exec(ctx, `UPDATE hackathon_judge_team_assignments
    SET excluded_due_to_coi=true,status='CONFLICT',updated_at=now()
    WHERE assignment_id=$1 AND judge_user_id=$2`, id, uid)
			return err
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"coiDeclared": true})
}

func (h *Handler) getJudgeQueue(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	round := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("round")))
	if round != Round1PPT && round != Round2Final {
		round = Round1PPT
	}
	editionIDStr := strings.TrimSpace(r.URL.Query().Get("editionId"))
	editionID, err := uuid.Parse(editionIDStr)
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid editionId query param required"))
		return
	}
	ctx := r.Context()

	type queueItem struct {
		TeamID             uuid.UUID      `json:"teamId"`
		CampusID           uuid.UUID      `json:"campusId"`
		DisplayLabel       string         `json:"displayLabel"`
		Round              string         `json:"round"`
		Status             string         `json:"status"`
		ExternalDeckURL    string         `json:"externalDeckUrl"`
		RepoURL            string         `json:"repoUrl"`
		CommitSHA          string         `json:"commitSha"`
		DemoURL            string         `json:"demoUrl"`
		VideoURL           string         `json:"videoUrl"`
		FinalDeckURL       string         `json:"finalDeckUrl"`
		ProblemSummary     string         `json:"problemSummary"`
		TargetUsers        string         `json:"targetUsers"`
		SolutionSummary    string         `json:"solutionSummary"`
		AgenticApproach    string         `json:"agenticApproach"`
		ArchitectureNotes  string         `json:"architectureNotes"`
		TechStack          []string       `json:"techStack"`
		ImpactFeasibility  string         `json:"impactFeasibility"`
		Assumptions        string         `json:"assumptions"`
		ThirdPartyAPIsUsed string         `json:"thirdPartyApisUsed"`
		SetupInstructions  string         `json:"setupInstructions"`
		Scores             map[string]int `json:"scores"`
		WeightedTotal      *float64       `json:"weightedTotal"`
		EligibilityPass    *bool          `json:"eligibilityPass"`
		OverallComment     string         `json:"overallComment"`
		Revision           int            `json:"revision"`
		EvaluationID       *uuid.UUID     `json:"evaluationId"`
	}
	var rub RubricDef
	items := make([]queueItem, 0, 32)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var assignment *uuid.UUID
		if raw := r.URL.Query().Get("assignmentId"); raw != "" {
			id, err := uuid.Parse(raw)
			if err != nil {
				return httputil.BadRequest("Invalid assignment")
			}
			assignment = &id
		}
		var allowed bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM hackathon_judge_assignments a WHERE user_id=$1 AND edition_id=$2 AND round=$3 AND ($4::uuid IS NULL OR id=$4) AND public.hackathon_active_judge(id) AND coi_declared AND NOT coi_has_conflict)`, uid, editionID, round, assignment).Scan(&allowed); err != nil {
			return err
		}
		if !allowed {
			return httputil.Forbidden("Active judge assignment and conflict clearance required")
		}
		var blindR1 bool
		if qErr := tx.QueryRow(ctx, `SELECT blind_judging_r1 FROM hackathon_editions WHERE id = $1`, editionID).Scan(&blindR1); qErr != nil {
			return qErr
		}
		var rErr error
		rub, rErr = ReadRubric(ctx, tx, editionID, round)
		if rErr != nil {
			return rErr
		}
		rows, qErr := tx.Query(ctx, `
			SELECT jta.team_id, jta.campus_id, t.name, jta.status,
			       COALESCE(s.external_deck_url,''), COALESCE(s.repo_url,''), COALESCE(s.commit_sha,''),
			       COALESCE(s.demo_url,''), COALESCE(s.video_url,''), COALESCE(s.final_deck_url,''),
			       COALESCE(s.problem_summary,''), COALESCE(s.target_users,''), COALESCE(s.solution_summary,''),
			       COALESCE(s.agentic_approach,''), COALESCE(s.architecture_notes,''), COALESCE(s.tech_stack,'{}'::text[]),
			       COALESCE(s.impact_feasibility,''), COALESCE(s.assumptions,''),
			       COALESCE(s.third_party_apis_used,''), COALESCE(s.setup_instructions,''),
			       COALESCE(ev.criterion_scores, '{}'::jsonb), ev.weighted_total, ev.eligibility_pass,
			       COALESCE(ev.overall_comment,''), ev.id,coalesce(ev.revision,0)
			FROM hackathon_judge_team_assignments jta
			JOIN hackathon_campuses c ON c.id = jta.campus_id AND c.edition_id = $2
			JOIN teams t ON t.id = jta.team_id
			JOIN hackathon_submissions s ON s.team_id = jta.team_id AND s.round = $3 AND s.status IN ('SUBMITTED','LOCKED','LATE')
			LEFT JOIN hackathon_evaluations ev ON ev.team_id = jta.team_id AND ev.round = $3 AND ev.judge_user_id = $1
			WHERE jta.judge_user_id = $1 AND jta.round = $3 AND public.hackathon_judges_team(jta.team_id,jta.round) AND ($4::uuid IS NULL OR jta.assignment_id=$4)
			ORDER BY jta.created_at ASC, jta.team_id ASC
		`, uid, editionID, round, assignment)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		idx := 0
		for rows.Next() {
			idx++
			var it queueItem
			var teamName string
			var rawScores []byte
			if sErr := rows.Scan(
				&it.TeamID, &it.CampusID, &teamName, &it.Status,
				&it.ExternalDeckURL, &it.RepoURL, &it.CommitSHA,
				&it.DemoURL, &it.VideoURL, &it.FinalDeckURL,
				&it.ProblemSummary, &it.TargetUsers, &it.SolutionSummary,
				&it.AgenticApproach, &it.ArchitectureNotes, &it.TechStack,
				&it.ImpactFeasibility, &it.Assumptions,
				&it.ThirdPartyAPIsUsed, &it.SetupInstructions,
				&rawScores, &it.WeightedTotal, &it.EligibilityPass, &it.OverallComment, &it.EvaluationID, &it.Revision,
			); sErr != nil {
				return sErr
			}
			it.Round = round
			if round == Round1PPT && blindR1 {
				it.DisplayLabel = fmt.Sprintf("Team #%02d", idx)
			} else {
				it.DisplayLabel = teamName
			}
			it.Scores = make(map[string]int, len(rub.Criteria))
			if err := json.Unmarshal(rawScores, &it.Scores); err != nil {
				return err
			}
			items = append(items, it)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"rubric": rub, "items": items})
}

// saveEvaluationField updates exactly ONE criterion/field atomically under row lock
// (matching the Injora/food_management zero-overwrite pattern) and logs to hackathon_evaluation_changes.
func (h *Handler) saveEvaluationField(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	teamID, err := httputil.ParseUUIDParam(r, "teamId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	round := strings.ToUpper(strings.TrimSpace(chi.URLParam(r, "round")))
	var body struct {
		Field           string  `json:"field"`           // criterion code | overallComment | privateOrganizerNote | eligibilityPass
		Score           *int    `json:"score"`           // used when field is a criterion code
		Text            *string `json:"text"`            // used for comments
		EligibilityPass *bool   `json:"eligibilityPass"` // used for eligibility toggle
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var total *float64
	var revision int
	var evalID uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		campusID, editionID, err := lockSheet(ctx, tx, teamID, round, uid)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock_shared(hashtextextended($1::text,5))", editionID.String()+round); err != nil {
			return err
		}
		rub, rErr := ReadRubric(ctx, tx, editionID, round)
		if rErr != nil {
			return rErr
		}
		// Ensure evaluation row exists.
		var rawScores []byte
		var curStatus string
		var beforeVal, afterVal *string
		eErr := tx.QueryRow(ctx, `
			INSERT INTO hackathon_evaluations (rubric_id, campus_id, team_id, round, judge_user_id, status,revision)
			VALUES ($1,$2,$3,$4,$5,'DRAFT',1)
			ON CONFLICT (round, team_id, judge_user_id) DO UPDATE SET updated_at = now(),revision=hackathon_evaluations.revision+1
			RETURNING id,criterion_scores,status,revision,weighted_total,CASE $6::text WHEN 'overallComment' THEN overall_comment WHEN 'privateOrganizerNote' THEN private_organizer_note WHEN 'eligibilityPass' THEN eligibility_pass::text END
		`, rub.ID, campusID, teamID, round, uid, body.Field).Scan(&evalID, &rawScores, &curStatus, &revision, &total, &beforeVal)
		if eErr != nil {
			return eErr
		}
		if curStatus == "SUBMITTED" || curStatus == "LOCKED" {
			return httputil.Conflict("SHEET_LOCKED", "This evaluation is submitted and locked")
		}
		scores := make(map[string]int, len(rub.Criteria))
		if err := json.Unmarshal(rawScores, &scores); err != nil {
			return err
		}

		switch body.Field {
		case "overallComment":
			v := ""
			if body.Text != nil {
				v = strings.TrimSpace(*body.Text)
			}
			afterVal = &v
			if _, uErr := tx.Exec(ctx, `UPDATE hackathon_evaluations SET overall_comment = $2, updated_at = now() WHERE id = $1`, evalID, v); uErr != nil {
				return uErr
			}
		case "privateOrganizerNote":
			v := ""
			if body.Text != nil {
				v = strings.TrimSpace(*body.Text)
			}
			afterVal = &v
			if _, uErr := tx.Exec(ctx, `UPDATE hackathon_evaluations SET private_organizer_note = $2, updated_at = now() WHERE id = $1`, evalID, v); uErr != nil {
				return uErr
			}
		case "eligibilityPass":
			if _, uErr := tx.Exec(ctx, `UPDATE hackathon_evaluations SET eligibility_pass = $2, updated_at = now() WHERE id = $1`, evalID, body.EligibilityPass); uErr != nil {
				return uErr
			}
			if body.EligibilityPass != nil {
				sv := strconv.FormatBool(*body.EligibilityPass)
				afterVal = &sv
			}
		default:
			validCrit := false
			for _, c := range rub.Criteria {
				if c.Code == body.Field {
					validCrit = true
					break
				}
			}
			if !validCrit {
				return httputil.BadRequest("Unknown rubric criterion")
			}
			if prev, exists := scores[body.Field]; exists {
				ps := strconv.Itoa(prev)
				beforeVal = &ps
			}
			if body.Score == nil {
				delete(scores, body.Field)
			} else {
				if *body.Score < 1 || *body.Score > rub.MaxScore {
					return httputil.BadRequest(fmt.Sprintf("Score must be between 1 and %d", rub.MaxScore))
				}
				scores[body.Field] = *body.Score
				ns := strconv.Itoa(*body.Score)
				afterVal = &ns
			}
			total = nil
			if wt, ok := ComputeWeightedTotal(rub, scores); ok {
				total = &wt
			}
			encoded, err := json.Marshal(scores)
			if err != nil {
				return err
			}
			if _, uErr := tx.Exec(ctx, `
				UPDATE hackathon_evaluations SET criterion_scores = $2::jsonb, weighted_total = $3, updated_at = now() WHERE id = $1
			`, evalID, string(encoded), total); uErr != nil {
				return uErr
			}
		}

		// Record isolated audit row.
		var email string
		if err := tx.QueryRow(ctx, `SELECT email FROM users WHERE id = $1`, uid).Scan(&email); err != nil {
			return err
		}
		if _, aErr := tx.Exec(ctx, `
			INSERT INTO hackathon_evaluation_changes (evaluation_id, field, before_value, after_value, changed_by, changed_by_email)
			VALUES ($1,$2,$3,$4,$5,$6)
		`, evalID, body.Field, beforeVal, afterVal, uid, email); aErr != nil {
			return aErr
		}
		_, err = tx.Exec(ctx, `
			UPDATE hackathon_judge_team_assignments SET status = 'DRAFT', updated_at = now()
			WHERE team_id = $1 AND round = $2 AND judge_user_id = $3 AND status = 'ASSIGNED'
		`, teamID, round, uid)
		return err
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"evaluationId": evalID, "weightedTotal": total, "revision": revision})
}

func (h *Handler) submitEvaluation(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	teamID, err := httputil.ParseUUIDParam(r, "teamId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	round := strings.ToUpper(strings.TrimSpace(chi.URLParam(r, "round")))
	ctx := r.Context()
	var input struct {
		Revision int `json:"revision"`
	}
	if err := httputil.DecodeJSON(r, &input); err != nil {
		httputil.HandleError(w, err)
		return
	}
	var total float64
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		_, editionID, err := lockSheet(ctx, tx, teamID, round, uid)
		if err != nil {
			return err
		}
		var evalID uuid.UUID
		var rawScores []byte
		var revision int
		qErr := tx.QueryRow(ctx, `
			SELECT id,criterion_scores,revision FROM hackathon_evaluations
			WHERE team_id=$1 AND round=$2 AND judge_user_id=$3 AND status IN ('DRAFT','REOPENED') AND eligibility_pass IS NOT NULL FOR UPDATE
		`, teamID, round, uid).Scan(&evalID, &rawScores, &revision)
		if qErr == nil && input.Revision != revision {
			return httputil.Conflict("STALE_SCORE", "Reload the latest saved evaluation")
		}
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.BadRequest("Complete the eligibility check and rubric before submitting")
		}
		if qErr != nil {
			return qErr
		}
		rub, rErr := ReadRubric(ctx, tx, editionID, round)
		if rErr != nil {
			return rErr
		}
		scores := make(map[string]int, len(rub.Criteria))
		if err := json.Unmarshal(rawScores, &scores); err != nil {
			return err
		}
		wt, ok := ComputeWeightedTotal(rub, scores)
		if !ok {
			return httputil.BadRequest("Every rubric criterion must be scored before submitting")
		}
		total = wt
		if _, uErr := tx.Exec(ctx, `
			UPDATE hackathon_evaluations SET status = 'SUBMITTED', weighted_total = $2, submitted_at = now(), updated_at = now() WHERE id = $1
		`, evalID, total); uErr != nil {
			return uErr
		}
		_, uErr := tx.Exec(ctx, `
			UPDATE hackathon_judge_team_assignments SET status = 'SUBMITTED', updated_at = now()
			WHERE team_id = $1 AND round = $2 AND judge_user_id = $3
		`, teamID, round, uid)
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"status": "SUBMITTED", "weightedTotal": total})
}

func (h *Handler) reopenEvaluation(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	evalID, err := httputil.ParseUUIDParam(r, "evalId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var campusID, teamID, judgeID uuid.UUID
		var round string
		if qErr := tx.QueryRow(ctx, `SELECT campus_id, team_id, judge_user_id, round FROM hackathon_evaluations WHERE id = $1`, evalID).Scan(&campusID, &teamID, &judgeID, &round); qErr != nil {
			return qErr
		}
		var festID uuid.UUID
		var deptID *uuid.UUID
		if fErr := tx.QueryRow(ctx, `
			SELECT e.fest_id, ev.department_id FROM hackathon_campuses c
			JOIN hackathon_editions e ON e.id = c.edition_id JOIN events ev ON ev.id = c.event_id WHERE c.id = $1
		`, campusID).Scan(&festID, &deptID); fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonManageCampus); cErr != nil {
			return cErr
		}
		if strings.TrimSpace(body.Reason) == "" {
			return httputil.BadRequest("Explain why this evaluation must be reopened")
		}
		// Reopening and publishing must agree on which operation happened first.
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text,6))", campusID.String()+round); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `UPDATE hackathon_judge_team_assignments SET status='DRAFT',updated_at=now() WHERE team_id=$1 AND round=$2 AND judge_user_id=$3 AND status='SUBMITTED' AND public.hackathon_review_open(campus_id,round)`, teamID, round, judgeID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return httputil.Conflict("NOT_REOPENABLE", "Only submitted reviews in an open round can be reopened")
		}
		tag, err = tx.Exec(ctx, `UPDATE hackathon_evaluations SET status='REOPENED',revision=revision+1,submitted_at=NULL,updated_at=now() WHERE id=$1 AND status='SUBMITTED'`, evalID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return httputil.Conflict("NOT_REOPENABLE", "Review state changed")
		}
		_, err = tx.Exec(ctx, `INSERT INTO hackathon_evaluation_changes (evaluation_id,field,before_value,after_value,reason,changed_by) VALUES ($1,'status','SUBMITTED','REOPENED',$2,$3)`, evalID, strings.TrimSpace(body.Reason), uid)
		return err
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"status": "REOPENED"})
}

func (h *Handler) computeCampusLeaderboard(ctx context.Context, tx pgx.Tx, campusID uuid.UUID, round string) ([]TeamAggregate, []JudgeStats, RubricDef, error) {
	var editionID uuid.UUID
	var diffThreshold float64
	if err := tx.QueryRow(ctx, `
		SELECT c.edition_id, e.third_judge_diff_threshold
		FROM hackathon_campuses c JOIN hackathon_editions e ON e.id = c.edition_id
		WHERE c.id = $1
	`, campusID).Scan(&editionID, &diffThreshold); err != nil {
		return nil, nil, RubricDef{}, err
	}
	rub, err := ReadRubric(ctx, tx, editionID, round)
	if err != nil {
		return nil, nil, RubricDef{}, err
	}

	rows, qErr := tx.Query(ctx, `
		SELECT ev.team_id, t.name, ev.judge_user_id, COALESCE(u.full_name, 'Judge'),
		       ev.weighted_total, ev.criterion_scores
		FROM hackathon_evaluations ev
		JOIN teams t ON t.id = ev.team_id
		LEFT JOIN users u ON u.id=ev.judge_user_id
		JOIN hackathon_judge_team_assignments j ON j.team_id=ev.team_id AND j.round=ev.round AND j.judge_user_id=ev.judge_user_id AND j.status IN ('SUBMITTED','LOCKED')
		JOIN hackathon_submissions s ON s.team_id=ev.team_id AND s.round=ev.round AND s.status IN ('SUBMITTED','LOCKED','LATE')
		WHERE t.deleted_at IS NULL AND ($2<>'ROUND_1_PPT' OR NOT EXISTS(SELECT FROM hackathon_team_meta m WHERE m.team_id=t.id AND m.direct_entry_approved_at IS NOT NULL))
AND ev.campus_id = $1 AND ev.round = $2 AND ev.status IN ('SUBMITTED','LOCKED') AND ev.weighted_total IS NOT NULL AND public.hackathon_team_eligible(ev.team_id,ev.round)
		AND public.hackathon_valid_review(j.assignment_id) AND NOT j.excluded_due_to_coi
	`, campusID, round)
	if qErr != nil {
		return nil, nil, rub, qErr
	}
	defer rows.Close()

	teamNames := make(map[uuid.UUID]string, 32)
	byTeam := make(map[uuid.UUID][]SheetScore, 32)
	judgeNames := make(map[uuid.UUID]string, 16)
	byJudge := make(map[uuid.UUID][]float64, 16)

	for rows.Next() {
		var tid, jid uuid.UUID
		var tName, jName string
		var total float64
		var rawScores []byte
		if sErr := rows.Scan(&tid, &tName, &jid, &jName, &total, &rawScores); sErr != nil {
			return nil, nil, rub, sErr
		}
		sc := make(map[string]int, len(rub.Criteria))
		if err := json.Unmarshal(rawScores, &sc); err != nil {
			return nil, nil, rub, err
		}
		teamNames[tid] = tName
		byTeam[tid] = append(byTeam[tid], SheetScore{JudgeUserID: jid, Total: total, Scores: sc})
		judgeNames[jid] = jName
		byJudge[jid] = append(byJudge[jid], total)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, rub, err
	}

	aggs := make([]TeamAggregate, 0, len(byTeam))
	for tid, sheets := range byTeam {
		aggs = append(aggs, AggregateTeamScores(tid, teamNames[tid], sheets, rub.TieBreakKeys, diffThreshold))
	}
	ranked := RankAggregates(aggs, rub.TieBreakKeys)

	stats := make([]JudgeStats, 0, len(byJudge))
	for jid, totals := range byJudge {
		mean, sd := ComputeJudgeStats(totals)
		stats = append(stats, JudgeStats{
			JudgeUserID: jid,
			JudgeName:   judgeNames[jid],
			Submitted:   len(totals),
			MeanScore:   mean,
			StdDev:      sd,
		})
	}
	return ranked, stats, rub, nil
}

func (h *Handler) getLeaderboard(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	campusID, err := uuid.Parse(strings.TrimSpace(r.URL.Query().Get("campusId")))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid campusId required"))
		return
	}
	round := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("round")))
	if round != Round1PPT && round != Round2Final {
		round = Round1PPT
	}
	ctx := r.Context()
	var coverage []reviewCoverage
	var ranked []TeamAggregate
	var stats []JudgeStats
	var rub RubricDef
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		var deptID *uuid.UUID
		if fErr := tx.QueryRow(ctx, `
			SELECT e.fest_id, ev.department_id FROM hackathon_campuses c
			JOIN hackathon_editions e ON e.id = c.edition_id JOIN events ev ON ev.id = c.event_id WHERE c.id = $1
		`, campusID).Scan(&festID, &deptID); fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonViewAllScores); cErr != nil {
			return cErr
		}
		var cErr error
		coverage, cErr = loadCoverage(ctx, tx, campusID, round)
		if cErr != nil {
			return cErr
		}
		ranked, stats, rub, cErr = h.computeCampusLeaderboard(ctx, tx, campusID, round)
		return cErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"rubric": rub, "rankings": ranked, "judgeStats": stats, "coverage": coverage})
}

func (h *Handler) promoteToFestResults(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		CampusID  uuid.UUID   `json:"campusId"`
		Round     string      `json:"round"`
		Count     int         `json:"count"`
		TieTeams  []uuid.UUID `json:"tieTeams"`
		TieReason string      `json:"tieReason"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	round := strings.ToUpper(strings.TrimSpace(body.Round))
	kind := "SHORTLIST"
	if round != Round1PPT && round != Round2Final {
		httputil.HandleError(w, httputil.BadRequest("Invalid round"))
		return
	}
	if round == Round2Final {
		kind = "FINAL"

	}
	ctx := r.Context()
	var promoted int
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID, eventID uuid.UUID
		var deptID *uuid.UUID

		if fErr := tx.QueryRow(ctx, `
			SELECT e.fest_id, c.event_id, ev.department_id
			FROM hackathon_campuses c
			JOIN hackathon_editions e ON e.id = c.edition_id
			JOIN events ev ON ev.id = c.event_id
			WHERE c.id = $1
		`, body.CampusID).Scan(&festID, &eventID, &deptID); fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonPublishResult); cErr != nil {
			return cErr
		}
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text,6))", body.CampusID.String()+round); err != nil {
			return err
		}
		if err := readyForResults(ctx, tx, body.CampusID, round); err != nil {
			return err
		}
		ranked, _, _, lErr := h.computeCampusLeaderboard(ctx, tx, body.CampusID, round)
		if lErr != nil {
			return lErr
		}
		var maxSeats, direct int
		if err := tx.QueryRow(ctx, `SELECT c.shortlist_target_max,(SELECT count(*) FROM hackathon_team_meta WHERE campus_id=c.id AND direct_entry_approved_at IS NOT NULL)
FROM hackathon_campuses c JOIN hackathon_editions e ON e.id=c.edition_id WHERE c.id=$1 AND e.status='ACTIVE'
AND (($2='ROUND_1_PPT' AND c.current_phase='R1_EVAL') OR ($2='ROUND_2_FINAL' AND c.current_phase IN ('DEMOS','JUDGING')))`, body.CampusID, round).Scan(&maxSeats, &direct); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return httputil.Conflict("ROUND_CLOSED", "Open the judging phase before promotion")
			}
			return err
		}
		count, err := promotionSeats(round, body.Count, maxSeats, direct)
		if err != nil {
			return err
		}
		picked, pErr := pickWithDecision(ranked, count, body.TieTeams, body.TieReason)
		if pErr != nil {
			if errors.Is(pErr, ErrReviewsPending) {
				return httputil.Conflict("REVIEWS_PENDING", pErr.Error())
			}
			if errors.Is(pErr, ErrCutoffTie) {
				return httputil.Conflict("CUTOFF_TIE", pErr.Error())
			}
			return httputil.Conflict("INSUFFICIENT_TEAMS", pErr.Error())
		}

		// Create/update fest_results draft for this campus event.
		var resultID uuid.UUID
		if qErr := tx.QueryRow(ctx, `
			INSERT INTO fest_results (event_id, kind, status, version, updated_at)
			VALUES ($1, $2::"FestResultKind", 'DRAFT', 1, now())
			ON CONFLICT (event_id,kind,version) DO UPDATE SET status='DRAFT',published_at=NULL,published_by=NULL,updated_at=now()
			WHERE fest_results.status<>'PUBLISHED'
			RETURNING id
		`, eventID, kind).Scan(&resultID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.Conflict("RESULT_PUBLISHED", "Withdraw published results before editing")
			}
			return qErr
		}
		if _, dErr := tx.Exec(ctx, `DELETE FROM fest_result_entries WHERE result_id = $1`, resultID); dErr != nil {
			return dErr
		}
		ids := make([]uuid.UUID, len(picked))
		ranks := make([]int32, len(picked))
		points := make([]int32, len(picked))
		for i, p := range picked {
			ids[i] = p.TeamID
			ranks[i] = int32(p.Rank)
			points[i] = int32(p.FinalScore)
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO fest_result_entries(result_id,placement,label,team_id,points_awarded)
			SELECT $1,r,CASE WHEN $2='FINAL' THEN format('Rank #%s Winner',r) ELSE 'Shortlisted' END,t,p
			FROM (SELECT unnest($3::uuid[]) AS t,unnest($4::integer[]) AS r,unnest($5::integer[]) AS p) AS picks
		`, resultID, kind, ids, ranks, points); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,new_state)
VALUES($1,'HACKATHON_PROMOTED','TEKRON_RESULT',$2,jsonb_build_object('round',$3::text,'teams',$4::uuid[],'tieTeams',$5::uuid[],'tieReason',$6::text))`, uid, resultID, round, ids, body.TieTeams, strings.TrimSpace(body.TieReason)); err != nil {
			return err
		}
		promoted = len(picked)
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"promoted": promoted, "kind": kind})
}

// SeedRubrics initializes new editions inside the organizer's transaction.
func SeedRubrics(ctx context.Context, tx pgx.Tx, editionID uuid.UUID) error {
	for _, round := range []string{Round1PPT, Round2Final} {
		def := DefaultRubric(round)
		if iErr := tx.QueryRow(ctx, `
			INSERT INTO hackathon_rubrics (edition_id, round, name, eligibility_rule, eligibility_short, max_score, total_marks, tie_break_keys)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
			ON CONFLICT (edition_id, round) DO UPDATE SET updated_at = now()
			RETURNING id
		`, editionID, def.Round, def.Name, def.EligibilityRule, def.EligibilityShort, def.MaxScore, def.TotalMarks, def.TieBreakKeys).Scan(&def.ID); iErr != nil {
			return iErr
		}
		for _, c := range def.Criteria {
			if _, cErr := tx.Exec(ctx, `
				INSERT INTO hackathon_rubric_criteria (rubric_id, code, label, description, level_descriptions, weight_pct, sort_order)
				VALUES ($1,$2,$3,$4,$5,$6,$7)
				ON CONFLICT (rubric_id, code) DO NOTHING
			`, def.ID, c.Code, c.Label, c.Description, c.LevelDescriptions, c.WeightPct, c.SortOrder); cErr != nil {
				return cErr
			}
		}
	}
	return nil
}

// Lock the assignment before its evaluation for all score transitions.
func lockSheet(ctx context.Context, tx pgx.Tx, team uuid.UUID, round string, judge uuid.UUID) (uuid.UUID, uuid.UUID, error) {
	var campus, edition uuid.UUID
	err := tx.QueryRow(ctx, `
		SELECT j.campus_id,c.edition_id FROM hackathon_judge_team_assignments j
		JOIN hackathon_campuses c ON c.id=j.campus_id
		JOIN hackathon_submissions s ON s.team_id=j.team_id AND s.round=j.round AND s.campus_id=j.campus_id
		WHERE j.team_id=$1 AND j.round=$2 AND j.judge_user_id=$3 AND public.hackathon_judges_team($1,$2)
		AND j.status IN ('ASSIGNED','DRAFT') AND s.status IN ('SUBMITTED','LOCKED','LATE') FOR UPDATE OF j
	`, team, round, judge).Scan(&campus, &edition)
	if errors.Is(err, pgx.ErrNoRows) {
		err = httputil.Forbidden("Review is unavailable, closed or already submitted")
	}
	return campus, edition, err
}

// Every submitted team must have a resolved decision, including teams that
// fall below the cutoff. Failed eligibility excludes the team from ranking.
func readyForResults(ctx context.Context, tx pgx.Tx, campus uuid.UUID, round string) error {
	var ready bool
	if err := tx.QueryRow(ctx, `SELECT public.hackathon_ready($1,$2)`, campus, round).Scan(&ready); err != nil {
		return err
	}
	if !ready {
		return httputil.Conflict("REVIEWS_PENDING", "Complete both reviews and all required third reviews before promotion")
	}
	return nil
}
