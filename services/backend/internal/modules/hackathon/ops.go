package hackathon

import (
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/judging"
	"github.com/nst-sdc/nst--events/services/backend/internal/realtime"
)

func phaseIndex(phase string) int {
	return slices.Index([]string{"REGISTRATION", "R1_SUBMISSION", "R1_EVAL", "SHORTLISTED", "CHECKIN", "OPENING", "PS_BRIEFING", "HACKING", "FINAL_SUBMISSION", "DEMOS", "JUDGING", "COMPLETED"}, phase)
}
func validPhase(phase string) bool { return phaseIndex(phase) >= 0 }
func nextPhase(current, next string) bool {
	return validPhase(current) && phaseIndex(next) == phaseIndex(current)+1
}

// sanitizeCSVCell prevents spreadsheet formula injection on exported CSV cells.
func sanitizeCSVCell(v string) string {
	trimmed := strings.TrimLeft(v, " \t")
	if trimmed != "" {
		switch trimmed[0] {
		case '=', '+', '-', '@':
			return "'" + v
		}
	}
	return v
}

func (h *Handler) getTwist(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	campusID, err := httputil.ParseUUIDParam(r, "campusId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var title, body string
	var releaseAt time.Time
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		qErr := tx.QueryRow(ctx, `
			SELECT title, body, release_at FROM hackathon_twists WHERE campus_id = $1
		`, campusID).Scan(&title, &body, &releaseAt)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Twist not available yet")
		}
		if qErr != nil {
			return qErr
		}
		// Staff can preview; participants strictly get 404 until release time AND check-in.
		var festID uuid.UUID
		var deptID *uuid.UUID
		if fErr := tx.QueryRow(ctx, `
			SELECT e.fest_id, ev.department_id
			FROM hackathon_campuses c
			JOIN hackathon_editions e ON e.id = c.edition_id
			JOIN events ev ON ev.id = c.event_id
			WHERE c.id = $1
		`, campusID).Scan(&festID, &deptID); fErr != nil {
			return fErr
		}
		if h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonManageEdition) == nil {
			return nil
		}
		if time.Now().UTC().Before(releaseAt) {
			return httputil.NotFound("Twist not available yet")
		}
		var checkedIn bool
		if cErr := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM hackathon_campuses c
				JOIN event_registrations er ON er.event_id = c.event_id
				JOIN check_ins ci ON ci.registration_id = er.id
				WHERE c.id = $1 AND er.user_id = $2 AND er.deleted_at IS NULL
			)
		`, campusID, uid).Scan(&checkedIn); cErr != nil {
			return cErr
		}
		if !checkedIn {
			return httputil.NotFound("Twist not available yet")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"title": title, "body": body, "releaseAt": releaseAt})
}

func (h *Handler) createMentorRequest(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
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
		TeamID        uuid.UUID `json:"teamId"`
		Category      string    `json:"category"`
		Summary       string    `json:"summary"`
		TableLocation string    `json:"tableLocation"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	cat := strings.ToUpper(strings.TrimSpace(body.Category))
	switch cat {
	case "ARCHITECTURE", "API_CLOUD", "AGENT_FRAMEWORK", "DEBUGGING", "PITCH", "OTHER":
	default:
		httputil.HandleError(w, httputil.BadRequest("Invalid mentor request category"))
		return
	}
	summary := strings.TrimSpace(body.Summary)
	if utf8.RuneCountInString(summary) < 4 || utf8.RuneCountInString(summary) > 400 {
		httputil.HandleError(w, httputil.BadRequest("Summary must be 4–400 characters"))
		return
	}
	ctx := r.Context()
	var id uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var isMember bool
		if mErr := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM event_registrations er
				JOIN hackathon_campuses c ON c.event_id = er.event_id
				WHERE c.id = $1 AND er.team_id = $2 AND er.user_id = $3
				  AND er.deleted_at IS NULL AND er.registration_status IN ('REGISTERED','WAITLISTED')
			)
		`, campusID, body.TeamID, uid).Scan(&isMember); mErr != nil {
			return mErr
		}
		if !isMember {
			return httputil.Forbidden("You must belong to this team on this campus to request a mentor")
		}
		return tx.QueryRow(ctx, `
			INSERT INTO hackathon_mentor_requests (campus_id, team_id, requested_by, category, summary, table_location)
			VALUES ($1, $2, $3, $4, $5, $6)
			RETURNING id
		`, campusID, body.TeamID, uid, cat, summary, strings.TrimSpace(body.TableLocation)).Scan(&id)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "status": "OPEN"})
}

func (h *Handler) listMentorQueue(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	campusIDStr := strings.TrimSpace(r.URL.Query().Get("campusId"))
	campusID, err := uuid.Parse(campusIDStr)
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid campusId query param required"))
		return
	}
	ctx := r.Context()
	type itemDTO struct {
		ID             uuid.UUID  `json:"id"`
		TeamID         uuid.UUID  `json:"teamId"`
		TeamName       string     `json:"teamName"`
		Category       string     `json:"category"`
		Summary        string     `json:"summary"`
		TableLocation  string     `json:"tableLocation"`
		Status         string     `json:"status"`
		Mine           bool       `json:"mine"`
		MentorName     string     `json:"mentorName"`
		ResolutionNote string     `json:"resolutionNote"`
		CreatedAt      time.Time  `json:"createdAt"`
		ResolvedAt     *time.Time `json:"resolvedAt"`
	}
	items := make([]itemDTO, 0, 20)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonMentorQueue); cErr != nil {
			return cErr
		}
		rows, qErr := tx.Query(ctx, `
			SELECT mr.id, mr.team_id, t.name, mr.category, mr.summary, mr.table_location, mr.status,
			       COALESCE(u.full_name, ''), coalesce(mr.mentor_user_id=public.current_user_id(),false), COALESCE(mr.resolution_note, ''), mr.created_at, mr.resolved_at
			FROM hackathon_mentor_requests mr
			JOIN teams t ON t.id = mr.team_id
			LEFT JOIN users u ON u.id = mr.mentor_user_id
			WHERE mr.campus_id = $1
			ORDER BY CASE mr.status WHEN 'OPEN' THEN 0 WHEN 'CLAIMED' THEN 1 WHEN 'IN_PROGRESS' THEN 2 ELSE 3 END,
			         mr.created_at ASC
		`, campusID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var it itemDTO
			if sErr := rows.Scan(&it.ID, &it.TeamID, &it.TeamName, &it.Category, &it.Summary, &it.TableLocation, &it.Status, &it.MentorName, &it.Mine, &it.ResolutionNote, &it.CreatedAt, &it.ResolvedAt); sErr != nil {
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"requests": items})
}

func (h *Handler) claimMentorRequest(w http.ResponseWriter, r *http.Request) {
	h.transitionMentorRequest(w, r, "CLAIMED", "")
}

func (h *Handler) releaseMentorRequest(w http.ResponseWriter, r *http.Request) {
	h.transitionMentorRequest(w, r, "OPEN", "")
}

func (h *Handler) resolveMentorRequest(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ResolutionNote string `json:"resolutionNote"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.transitionMentorRequest(w, r, "RESOLVED", strings.TrimSpace(body.ResolutionNote))
}

func (h *Handler) transitionMentorRequest(w http.ResponseWriter, r *http.Request, targetStatus, note string) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	reqID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var campusID uuid.UUID
		qErr := tx.QueryRow(ctx, `SELECT campus_id FROM hackathon_mentor_requests WHERE id = $1 FOR UPDATE`, reqID).Scan(&campusID)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Mentor request not found")
		}
		if qErr != nil {
			return qErr
		}
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonMentorQueue); cErr != nil {
			return cErr
		}
		manager := false
		if targetStatus == "OPEN" {
			subj, err := festauthz.LoadSubject(ctx, tx, uid)
			if err != nil {
				return err
			}
			manager = festauthz.Allow(subj, festauthz.CapHackathonManageCampus, festauthz.Target{FestID: festID, DepartmentID: deptID})
		}
		tag, err := tx.Exec(ctx, `
   UPDATE hackathon_mentor_requests SET status=$3,
			mentor_user_id=CASE WHEN $3='OPEN' THEN NULL ELSE $2::uuid END,
			updated_at=now(),
			claimed_at=CASE WHEN $3='CLAIMED' THEN now() WHEN $3='OPEN' THEN NULL ELSE claimed_at END,
			resolved_at=CASE WHEN $3='RESOLVED' THEN now() ELSE NULL END,
			resolution_note=$4
			WHERE id=$1 AND (
				($3='CLAIMED' AND status='OPEN') OR
				($3='OPEN' AND (mentor_user_id=$2 OR $5::boolean) AND status IN ('CLAIMED','IN_PROGRESS')) OR
				($3='RESOLVED' AND mentor_user_id=$2 AND status IN ('CLAIMED','IN_PROGRESS'))
			)
		`, reqID, uid, targetStatus, note, manager)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return httputil.Conflict("REQUEST_CHANGED", "This request has changed or belongs to another mentor")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"status": targetStatus})
}

func (h *Handler) loadCampusScope(ctx context.Context, tx pgx.Tx, campusID uuid.UUID) (festID uuid.UUID, deptID *uuid.UUID, err error) {
	qErr := tx.QueryRow(ctx, `
		SELECT e.fest_id, ev.department_id
		FROM hackathon_campuses c
		JOIN hackathon_editions e ON e.id = c.edition_id
		JOIN events ev ON ev.id = c.event_id
		WHERE c.id = $1
	`, campusID).Scan(&festID, &deptID)
	if errors.Is(qErr, pgx.ErrNoRows) {
		return uuid.Nil, nil, httputil.NotFound("Hackathon campus not found")
	}
	return festID, deptID, qErr
}

func (h *Handler) loadEditionFest(ctx context.Context, tx pgx.Tx, editionID uuid.UUID) (uuid.UUID, error) {
	var festID uuid.UUID
	err := tx.QueryRow(ctx, `SELECT fest_id FROM hackathon_editions WHERE id = $1`, editionID).Scan(&festID)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, httputil.NotFound("Hackathon edition not found")
	}
	return festID, err
}

func (h *Handler) listStaffEditions(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	type rowDTO struct {
		ID                uuid.UUID  `json:"id"`
		FestID            uuid.UUID  `json:"festId"`
		Slug              string     `json:"slug"`
		Name              string     `json:"name"`
		Theme             string     `json:"theme"`
		Status            string     `json:"status"`
		RegOpensAt        *time.Time `json:"regOpensAt"`
		RegClosesAt       *time.Time `json:"regClosesAt"`
		R1OpensAt         *time.Time `json:"r1OpensAt"`
		R1ClosesAt        *time.Time `json:"r1ClosesAt"`
		R1EvalOpensAt     *time.Time `json:"r1EvalOpensAt"`
		R1EvalClosesAt    *time.Time `json:"r1EvalClosesAt"`
		R2ConfirmBy       *time.Time `json:"r2ConfirmBy"`
		LogisticsCutoffAt *time.Time `json:"logisticsCutoffAt"`
	}
	items := make([]rowDTO, 0, 4)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var hasAnyRole bool
		if rErr := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM fest_members fm
				WHERE fm.user_id = $1 AND fm.active = true
				  AND fm.fest_role::text IN ('SRC','SRC_1YR','SRC_2YR','HEAD','CAMPUS_REP','FACULTY_COORDINATOR')
			)
		`, uid).Scan(&hasAnyRole); rErr != nil {
			return rErr
		}
		if !hasAnyRole {
			return httputil.Forbidden("Hackathon Command Center access requires an assigned organiser, rep, or faculty role")
		}
		rows, qErr := tx.Query(ctx, `
			SELECT e.id, e.fest_id, e.slug, e.name, e.theme, e.status, e.reg_opens_at,e.reg_closes_at,e.r1_opens_at,e.r1_closes_at,e.r1_eval_opens_at,e.r1_eval_closes_at,e.r2_confirm_by,e.logistics_cutoff_at
			FROM hackathon_editions e
			WHERE EXISTS (
				SELECT 1 FROM fest_members fm
				WHERE fm.fest_id = e.fest_id AND fm.user_id = $1 AND fm.active = true
				  AND fm.fest_role::text IN ('SRC','SRC_1YR','SRC_2YR','HEAD','CAMPUS_REP','FACULTY_COORDINATOR')
			)
			ORDER BY e.created_at DESC
		`, uid)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var it rowDTO
			if sErr := rows.Scan(&it.ID, &it.FestID, &it.Slug, &it.Name, &it.Theme, &it.Status, &it.RegOpensAt, &it.RegClosesAt, &it.R1OpensAt, &it.R1ClosesAt, &it.R1EvalOpensAt, &it.R1EvalClosesAt, &it.R2ConfirmBy, &it.LogisticsCutoffAt); sErr != nil {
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"editions": items})
}

func (h *Handler) createEdition(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		FestID            uuid.UUID  `json:"festId"`
		Slug              string     `json:"slug"`
		Name              string     `json:"name"`
		Theme             string     `json:"theme"`
		Description       string     `json:"description"`
		TeamMin           int        `json:"teamMin"`
		TeamMax           int        `json:"teamMax"`
		RegOpensAt        *time.Time `json:"regOpensAt"`
		RegClosesAt       *time.Time `json:"regClosesAt"`
		R1OpensAt         *time.Time `json:"r1OpensAt"`
		R1ClosesAt        *time.Time `json:"r1ClosesAt"`
		R1EvalOpensAt     *time.Time `json:"r1EvalOpensAt"`
		R1EvalClosesAt    *time.Time `json:"r1EvalClosesAt"`
		R2ConfirmBy       *time.Time `json:"r2ConfirmBy"`
		LogisticsCutoffAt *time.Time `json:"logisticsCutoffAt"`
		Status            string     `json:"status"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	if strings.EqualFold(strings.TrimSpace(body.Slug), "current") {
		httputil.HandleError(w, httputil.BadRequest("Choose a slug other than current"))
		return
	}
	if body.TeamMin <= 0 {
		body.TeamMin = 3
	}
	if body.TeamMax < body.TeamMin {
		body.TeamMax = max(4, body.TeamMin)
	}
	if body.Status != "" && body.Status != "DRAFT" {
		httputil.HandleError(w, httputil.BadRequest("Create a draft, link campuses and then activate"))
		return
	}
	body.Status = "DRAFT"
	if body.Theme == "" {
		body.Theme = "Agentic AI"
	}
	ctx := r.Context()
	var id uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if cErr := h.requireCap(ctx, tx, uid, body.FestID, nil, festauthz.CapHackathonManageEdition); cErr != nil {
			return cErr
		}
		err := tx.QueryRow(ctx, `
			INSERT INTO hackathon_editions (
				fest_id, slug, name, theme, description, team_min, team_max,
				reg_opens_at, reg_closes_at, r1_opens_at, r1_closes_at, r2_confirm_by, logistics_cutoff_at,
				status, created_by, r1_eval_opens_at, r1_eval_closes_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
			RETURNING id
		`, body.FestID, strings.ToLower(strings.TrimSpace(body.Slug)), strings.TrimSpace(body.Name),
			strings.TrimSpace(body.Theme), strings.TrimSpace(body.Description), body.TeamMin, body.TeamMax,
			body.RegOpensAt, body.RegClosesAt, body.R1OpensAt, body.R1ClosesAt, body.R2ConfirmBy, body.LogisticsCutoffAt,
			body.Status, uid, body.R1EvalOpensAt, body.R1EvalClosesAt).Scan(&id)
		if err != nil {
			return err
		}
		return judging.SeedRubrics(ctx, tx, id)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"id": id})
}

func (h *Handler) updateEdition(w http.ResponseWriter, r *http.Request) {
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
		ReplaceDraftSchedule bool       `json:"replaceDraftSchedule"`
		Status               *string    `json:"status"`
		RegOpensAt           *time.Time `json:"regOpensAt"`
		RegClosesAt          *time.Time `json:"regClosesAt"`
		AllowLateR1          *bool      `json:"allowLateR1"`
		BlindJudgingR1       *bool      `json:"blindJudgingR1"`
		R1OpensAt            *time.Time `json:"r1OpensAt"`
		R1ClosesAt           *time.Time `json:"r1ClosesAt"`
		R1EvalOpensAt        *time.Time `json:"r1EvalOpensAt"`
		R1EvalClosesAt       *time.Time `json:"r1EvalClosesAt"`
		R2ConfirmBy          *time.Time `json:"r2ConfirmBy"`
		LogisticsCutoff      *time.Time `json:"logisticsCutoffAt"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, fErr := h.loadEditionFest(ctx, tx, editionID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); cErr != nil {
			return cErr
		}
		var previous string
		if err := tx.QueryRow(ctx, `SELECT status FROM hackathon_editions WHERE id=$1 FOR UPDATE`, editionID).Scan(&previous); err != nil {
			return err
		}
		validTransition := body.Status != nil && ((previous == "DRAFT" && *body.Status == "ACTIVE") || (previous == "ACTIVE" && *body.Status == "ARCHIVED"))
		if previous == "ARCHIVED" || (body.Status != nil && *body.Status != previous && !validTransition) {
			return httputil.Conflict("EDITION_STATE", "Refresh the edition before changing status")
		}
		_, uErr := tx.Exec(ctx, `
 UPDATE hackathon_editions SET
				status = COALESCE($2, status),
				allow_late_r1 = COALESCE($3, allow_late_r1),
				blind_judging_r1 = COALESCE($4, blind_judging_r1),
				r1_opens_at = CASE WHEN $13 THEN $5 ELSE COALESCE($5, r1_opens_at) END,
				r1_closes_at = CASE WHEN $13 THEN $6 ELSE COALESCE($6, r1_closes_at) END,
				r2_confirm_by = CASE WHEN $13 THEN $7 ELSE COALESCE($7, r2_confirm_by) END,
				logistics_cutoff_at = CASE WHEN $13 THEN $8 ELSE COALESCE($8, logistics_cutoff_at) END,
			r1_eval_opens_at = CASE WHEN $13 THEN $9 ELSE COALESCE($9, r1_eval_opens_at) END,
			r1_eval_closes_at = CASE WHEN $13 THEN $10 ELSE COALESCE($10, r1_eval_closes_at) END,
                reg_opens_at = CASE WHEN $13 THEN $11 ELSE COALESCE($11, reg_opens_at) END,
                reg_closes_at = CASE WHEN $13 THEN $12 ELSE COALESCE($12, reg_closes_at) END,
				updated_at = now()
			WHERE id = $1
		`, editionID, body.Status, body.AllowLateR1, body.BlindJudgingR1, body.R1OpensAt, body.R1ClosesAt, body.R2ConfirmBy, body.LogisticsCutoff, body.R1EvalOpensAt, body.R1EvalClosesAt, body.RegOpensAt, body.RegClosesAt, body.ReplaceDraftSchedule && previous == "DRAFT")
		if uErr != nil {
			return uErr
		}
		if body.Status != nil && *body.Status == "ARCHIVED" {
			var outstanding bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM hackathon_campuses c WHERE c.edition_id=$1 AND
(c.current_phase<>'COMPLETED' OR EXISTS(SELECT FROM hackathon_appeals a WHERE a.campus_id=c.id AND a.status IN ('OPEN','REVIEWING'))
OR EXISTS(SELECT FROM hackathon_rep_reports a WHERE a.campus_id=c.id AND a.status IN ('OPEN','ACKNOWLEDGED'))
OR EXISTS(SELECT FROM hackathon_mentor_requests a WHERE a.campus_id=c.id AND a.status IN ('OPEN','CLAIMED','IN_PROGRESS'))
OR (c.no_award_reason IS NULL AND NOT EXISTS(SELECT FROM hackathon_winner_logistics l WHERE l.campus_id=c.id AND l.locked_at IS NOT NULL))))`, editionID).Scan(&outstanding); err != nil {
				return err
			}
			if outstanding {
				return httputil.Conflict("OPEN_OPERATIONS", "Finish every campus, close reports, mentoring and appeals, and record prize handovers")
			}
			return nil
		}
		if previous == "DRAFT" && (body.Status == nil || *body.Status == "DRAFT") {
			return nil
		}
		// The registration trigger synchronizes linked Tekron events before validation.
		var ready bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM hackathon_editions e WHERE e.id=$1
AND e.reg_opens_at<e.reg_closes_at AND e.reg_closes_at<=e.r1_closes_at AND e.r1_opens_at<e.r1_closes_at
AND e.r1_closes_at<=e.r1_eval_opens_at AND e.r1_eval_opens_at<e.r1_eval_closes_at AND e.r1_eval_closes_at<e.r2_confirm_by
AND EXISTS(SELECT FROM hackathon_campuses WHERE edition_id=e.id)
AND (e.slug<>'nst-tekron-2027-agentic-ai' OR
 ((SELECT count(*) FROM hackathon_campuses WHERE edition_id=e.id)=4
 AND EXISTS(SELECT FROM hackathon_campuses WHERE edition_id=e.id AND code='pune')
 AND EXISTS(SELECT FROM hackathon_campuses WHERE edition_id=e.id AND code IN ('ru','rishihood','delhi'))
 AND EXISTS(SELECT FROM hackathon_campuses WHERE edition_id=e.id AND code IN ('blr','bangalore','bengaluru'))
 AND EXISTS(SELECT FROM hackathon_campuses WHERE edition_id=e.id AND code IN ('hyd','hyderabad'))))
AND NOT EXISTS(SELECT FROM hackathon_campuses c LEFT JOIN events v ON v.id=c.event_id WHERE c.edition_id=e.id AND
(v.id IS NULL OR v.deleted_at IS NOT NULL OR (($2='DRAFT' OR e.reg_closes_at>now()) AND (v.state<>'PUBLISHED' OR v.fest_visibility<>'PUBLISHED')) OR v.registration_type<>'TEAM'
OR (e.slug='nst-tekron-2027-agentic-ai' AND (v.slug IS NULL OR (v.registration_state='CLOSED' AND $2='DRAFT') OR e.team_min<>3 OR e.team_max<>4))
OR v.team_min IS DISTINCT FROM e.team_min OR v.team_max IS DISTINCT FROM e.team_max OR v.department_id IS NULL
OR v.start_time-interval '1 hour'>c.hackathon_starts_at OR v.end_time<c.hackathon_ends_at OR v.registration_start_time>e.reg_opens_at OR v.registration_end_time<e.reg_closes_at
OR c.hackathon_starts_at IS NULL OR c.hackathon_ends_at IS NULL OR e.r2_confirm_by>=c.hackathon_starts_at
OR c.hackathon_starts_at>=c.hackathon_ends_at OR e.logistics_cutoff_at IS NULL OR c.hackathon_ends_at>=e.logistics_cutoff_at OR ($2='DRAFT' AND c.hackathon_ends_at>c.hackathon_starts_at+interval '510 minutes'))))`, editionID, previous).Scan(&ready); err != nil {
			return err
		}
		if !ready {
			return httputil.Conflict("SETUP_INCOMPLETE", "Check all deadlines and published team events. The inter-campus hackathon requires Delhi NCR, Pune, Bangalore and Hyderabad with registration enabled for 3–4 students.")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) upsertCampus(w http.ResponseWriter, r *http.Request) {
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
		EventID            uuid.UUID  `json:"eventId"`
		Code               string     `json:"code"`
		DisplayName        string     `json:"displayName"`
		IsOutstation       bool       `json:"isOutstation"`
		ShortlistTargetMin int        `json:"shortlistTargetMin"`
		ShortlistTargetMax int        `json:"shortlistTargetMax"`
		HackathonStartsAt  *time.Time `json:"hackathonStartsAt"`
		HackathonEndsAt    *time.Time `json:"hackathonEndsAt"`
		SortOrder          int        `json:"sortOrder"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	if (body.HackathonStartsAt == nil) != (body.HackathonEndsAt == nil) || body.HackathonStartsAt != nil && (!body.HackathonStartsAt.Before(*body.HackathonEndsAt) || body.HackathonEndsAt.Sub(*body.HackathonStartsAt) > 510*time.Minute) {
		httputil.HandleError(w, httputil.BadRequest("Set an upload deadline within 8 hours 30 minutes of the build start"))
		return
	}
	if body.ShortlistTargetMin <= 0 {
		body.ShortlistTargetMin = 10
	}
	if body.ShortlistTargetMax < body.ShortlistTargetMin {
		body.ShortlistTargetMax = max(15, body.ShortlistTargetMin)
	}
	ctx := r.Context()
	var id uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, fErr := h.loadEditionFest(ctx, tx, editionID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); cErr != nil {
			return cErr
		}
		var status string
		if err := tx.QueryRow(ctx, `SELECT status FROM hackathon_editions WHERE id=$1 FOR UPDATE`, editionID).Scan(&status); err != nil {
			return err
		}
		if status == "ACTIVE" {
			var ok bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM hackathon_editions e JOIN hackathon_campuses c ON c.edition_id=e.id JOIN events v ON v.id=c.event_id
WHERE e.id=$1 AND c.event_id=$2 AND c.current_phase IN ('REGISTRATION','R1_SUBMISSION','R1_EVAL','SHORTLISTED','CHECKIN','OPENING','PS_BRIEFING')
AND e.r2_confirm_by<$3::timestamptz AND $4::timestamptz<e.logistics_cutoff_at AND v.start_time-interval '1 hour'<=$3 AND v.end_time>=$4
AND ($5::int>1 OR NOT EXISTS(SELECT FROM hackathon_team_meta m WHERE m.campus_id=c.id AND m.direct_entry_approved_at IS NOT NULL))
AND (c.shortlist_target_max=$5 OR NOT EXISTS(SELECT FROM fest_results f WHERE f.event_id=c.event_id AND f.status='PUBLISHED')))`, editionID, body.EventID, body.HackathonStartsAt, body.HackathonEndsAt, body.ShortlistTargetMax).Scan(&ok); err != nil {
				return err
			}
			if !ok {
				return httputil.Conflict("CAMPUS_FROZEN", "Link campuses in draft. Check the build window, phase and published seat count.")
			}
		}
		if status == "ARCHIVED" {
			return httputil.Conflict("ARCHIVED", "Edition is archived")
		}
		var valid bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM events ev WHERE ev.id=$1 AND ev.fest_id=$2 AND ev.deleted_at IS NULL AND ev.department_id IS NOT NULL AND ev.registration_type='TEAM')
 AND NOT EXISTS(SELECT FROM hackathon_campuses WHERE edition_id=$3 AND code=$4 AND event_id<>$1)`, body.EventID, festID, editionID, strings.ToLower(strings.TrimSpace(body.Code))).Scan(&valid); err != nil {
			return err
		}
		if !valid {
			return httputil.BadRequest("Choose a team event in a department of this fest. Linked campuses cannot change events.")
		}
		return tx.QueryRow(ctx, `
			INSERT INTO hackathon_campuses (
				edition_id, event_id, code, display_name, is_outstation,
				shortlist_target_min, shortlist_target_max, hackathon_starts_at, hackathon_ends_at, sort_order
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
			ON CONFLICT (edition_id, code) DO UPDATE SET
				event_id = EXCLUDED.event_id,
				display_name = EXCLUDED.display_name,
				is_outstation = EXCLUDED.is_outstation,
				shortlist_target_min = EXCLUDED.shortlist_target_min,
				shortlist_target_max = EXCLUDED.shortlist_target_max,
				hackathon_starts_at = EXCLUDED.hackathon_starts_at,
				hackathon_ends_at = EXCLUDED.hackathon_ends_at,
				sort_order = EXCLUDED.sort_order,
				updated_at = now()
			RETURNING id
		`, editionID, body.EventID, strings.ToLower(strings.TrimSpace(body.Code)), strings.TrimSpace(body.DisplayName),
			body.IsOutstation, body.ShortlistTargetMin, body.ShortlistTargetMax, body.HackathonStartsAt, body.HackathonEndsAt, body.SortOrder).Scan(&id)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"id": id})
}

func (h *Handler) upsertProblemStatement(w http.ResponseWriter, r *http.Request) {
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
		Code                 string    `json:"code"`
		Domain               string    `json:"domain"`
		Title                string    `json:"title"`
		Description          string    `json:"description"`
		DemoTest             *string   `json:"demoTest"`
		ExpectedCapabilities *[]string `json:"expectedCapabilities"`
		APIGuidelines        *string   `json:"apiGuidelines"`
		MaxTeamsPerCampus    *int      `json:"maxTeamsPerCampus"`
		SortOrder            *int      `json:"sortOrder"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	var demoTest, apiGuidelines *string
	if body.DemoTest != nil {
		v := strings.TrimSpace(*body.DemoTest)
		demoTest = &v
	}
	if body.APIGuidelines != nil {
		v := strings.TrimSpace(*body.APIGuidelines)
		apiGuidelines = &v
	}
	ctx := r.Context()
	var id uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, fErr := h.loadEditionFest(ctx, tx, editionID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); cErr != nil {
			return cErr
		}
		return tx.QueryRow(ctx, `
			INSERT INTO hackathon_problem_statements (
				edition_id, code, domain, title, description, demo_test,
				expected_capabilities, api_guidelines, max_teams_per_campus, sort_order
			) VALUES (
				$1, $2, $3, $4, $5, COALESCE($6, ''),
				COALESCE($7::text[], '{}'::text[]), COALESCE($8, ''), $9, COALESCE($10, 0)
			)
			ON CONFLICT (edition_id, code) DO UPDATE SET
				domain = EXCLUDED.domain,
				title = EXCLUDED.title,
				description = EXCLUDED.description,
				demo_test = COALESCE($6, hackathon_problem_statements.demo_test),
				expected_capabilities = COALESCE($7::text[], hackathon_problem_statements.expected_capabilities),
				api_guidelines = COALESCE($8, hackathon_problem_statements.api_guidelines),
				max_teams_per_campus = COALESCE($9, hackathon_problem_statements.max_teams_per_campus),
				sort_order = COALESCE($10, hackathon_problem_statements.sort_order)
			RETURNING id
		`, editionID, strings.TrimSpace(body.Code), strings.TrimSpace(body.Domain), strings.TrimSpace(body.Title),
			strings.TrimSpace(body.Description), demoTest, body.ExpectedCapabilities,
			apiGuidelines, body.MaxTeamsPerCampus, body.SortOrder).Scan(&id)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"id": id})
}

func (h *Handler) deleteProblemStatement(w http.ResponseWriter, r *http.Request) {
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
	psID, err := httputil.ParseUUIDParam(r, "psId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, fErr := h.loadEditionFest(ctx, tx, editionID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); cErr != nil {
			return cErr
		}
		var inUse bool
		if qErr := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM hackathon_team_meta WHERE edition_id = $1 AND problem_statement_id = $2)`, editionID, psID).Scan(&inUse); qErr != nil {
			return qErr
		}
		if inUse {
			return httputil.Conflict("PS_IN_USE", "Cannot delete a problem statement already selected by a team.")
		}
		tag, dErr := tx.Exec(ctx, `DELETE FROM hackathon_problem_statements WHERE id = $1 AND edition_id = $2`, psID, editionID)
		if dErr != nil {
			return dErr
		}
		if tag.RowsAffected() == 0 {
			return httputil.NotFound("Problem statement not found")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) getEditionOverview(w http.ResponseWriter, r *http.Request) {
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
	type campusStats struct {
		ID                 uuid.UUID  `json:"id"`
		EventID            uuid.UUID  `json:"eventId"`
		Code               string     `json:"code"`
		DisplayName        string     `json:"displayName"`
		CurrentPhase       string     `json:"currentPhase"`
		PhaseEndsAt        *time.Time `json:"phaseEndsAt"`
		IsOutstation       bool       `json:"isOutstation"`
		HackathonStartsAt  *time.Time `json:"hackathonStartsAt"`
		HackathonEndsAt    *time.Time `json:"hackathonEndsAt"`
		ShortlistTargetMax int        `json:"shortlistTargetMax"`
		TotalTeams         int        `json:"totalTeams"`
		R1Submitted        int        `json:"r1Submitted"`
		DirectEntryCount   int        `json:"directEntryCount"`
		ShortlistedCount   int        `json:"shortlistedCount"`
		R2ConfirmedCount   int        `json:"r2ConfirmedCount"`
		CheckedInCount     int        `json:"checkedInCount"`
		Attendees          int        `json:"attendees"`
		FinalSubmitted     int        `json:"finalSubmitted"`
		OpenEscalations    int        `json:"openEscalations"`
		OpenMentorRequests int        `json:"openMentorRequests"`
	}
	campuses := make([]campusStats, 0, 4)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, fErr := h.loadEditionFest(ctx, tx, editionID)
		if fErr != nil {
			return fErr
		}
		subj, err := festauthz.LoadSubject(ctx, tx, uid)
		if err != nil {
			return err
		}
		if !festauthz.CapabilitySnapshot(subj, festID)[string(festauthz.CapHackathonViewSubmits)] {
			return httputil.Forbidden("No campus access")
		}
		rows, qErr := tx.Query(ctx, `
			SELECT c.id, c.event_id, c.code, c.display_name, c.current_phase, c.phase_ends_at,c.is_outstation,c.hackathon_starts_at,c.hackathon_ends_at,c.shortlist_target_max,
			       (SELECT COUNT(*)::int FROM teams t WHERE t.event_id = c.event_id AND t.deleted_at IS NULL),
			       (SELECT COUNT(*)::int FROM hackathon_submissions s WHERE s.campus_id = c.id AND s.round = 'ROUND_1_PPT' AND s.status IN ('SUBMITTED','LOCKED','LATE')),
			       (SELECT COUNT(*)::int FROM hackathon_team_meta tm WHERE tm.campus_id = c.id AND tm.direct_entry_approved_at IS NOT NULL),
			       (SELECT COUNT(*)::int FROM hackathon_team_meta tm WHERE tm.campus_id = c.id AND tm.track_status IN ('BYPASSED_DIRECT','SHORTLISTED','R2_CONFIRMED','R2_CHECKED_IN','FINAL_SUBMITTED','WINNER')),
			       (SELECT COUNT(*)::int FROM hackathon_team_meta tm WHERE tm.campus_id = c.id AND tm.track_status IN ('R2_CONFIRMED','R2_CHECKED_IN','FINAL_SUBMITTED','WINNER')),
			       attendance.teams, attendance.people,
			       (SELECT COUNT(*)::int FROM hackathon_submissions s WHERE s.campus_id = c.id AND s.round = 'ROUND_2_FINAL' AND s.status IN ('SUBMITTED','LOCKED','LATE')),
			       (SELECT COUNT(*)::int FROM hackathon_rep_reports rr WHERE rr.campus_id = c.id AND rr.report_type = 'DEVIATION_ESCALATION' AND rr.status = 'OPEN'),
			       (SELECT COUNT(*)::int FROM hackathon_mentor_requests mr WHERE mr.campus_id = c.id AND mr.status = 'OPEN')
			FROM hackathon_campuses c
			CROSS JOIN LATERAL (
				SELECT count(DISTINCT t.id)::int AS teams, count(*)::int AS people
				FROM teams t CROSS JOIN LATERAL public.hackathon_roster(t.id) r
				WHERE t.event_id=c.event_id AND t.deleted_at IS NULL AND r.checked_in
			) attendance
			WHERE c.edition_id = $1 AND public.hackathon_scope(c.id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR'])
			ORDER BY c.sort_order ASC, c.display_name ASC
		`, editionID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var cs campusStats
			if sErr := rows.Scan(
				&cs.ID, &cs.EventID, &cs.Code, &cs.DisplayName, &cs.CurrentPhase, &cs.PhaseEndsAt, &cs.IsOutstation, &cs.HackathonStartsAt, &cs.HackathonEndsAt, &cs.ShortlistTargetMax,
				&cs.TotalTeams, &cs.R1Submitted, &cs.DirectEntryCount, &cs.ShortlistedCount,
				&cs.R2ConfirmedCount, &cs.CheckedInCount, &cs.Attendees, &cs.FinalSubmitted, &cs.OpenEscalations, &cs.OpenMentorRequests,
			); sErr != nil {
				return sErr
			}
			campuses = append(campuses, cs)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"campuses": campuses})
}

const canExtendDraftSQL = `e.status='ACTIVE' AND s.status='DRAFT'
 AND (s.late_allowed_until IS NULL OR s.late_allowed_until<=clock_timestamp())
 AND ((s.round='ROUND_1_PPT' AND c.current_phase IN ('REGISTRATION','R1_SUBMISSION') AND clock_timestamp()>=e.r1_opens_at AND e.r1_closes_at IS NOT NULL)
 OR (s.round='ROUND_2_FINAL' AND c.current_phase IN ('HACKING','FINAL_SUBMISSION') AND clock_timestamp()>=c.hackathon_starts_at AND c.hackathon_ends_at IS NOT NULL))`

func (h *Handler) listCampusSubmissions(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	campusID, err := httputil.ParseUUIDParam(r, "campusId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	round := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("round")))
	if round == "" {
		round = "ROUND_1_PPT"
	}
	ctx := r.Context()
	type subRow struct {
		ID               uuid.UUID  `json:"id"`
		TeamID           uuid.UUID  `json:"teamId"`
		TeamName         string     `json:"teamName"`
		Round            string     `json:"round"`
		Status           string     `json:"status"`
		ExternalDeckURL  string     `json:"externalDeckUrl"`
		RepoURL          string     `json:"repoUrl"`
		DemoURL          string     `json:"demoUrl"`
		ProblemSummary   string     `json:"problemSummary"`
		AgenticApproach  string     `json:"agenticApproach"`
		IsLate           bool       `json:"isLate"`
		SubmittedAt      *time.Time `json:"submittedAt"`
		LateAllowedUntil *time.Time `json:"lateAllowedUntil"`
		CanExtend        bool       `json:"canExtend"`
	}
	items := make([]subRow, 0, 50)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonViewSubmits); cErr != nil {
			return cErr
		}
		rows, qErr := tx.Query(ctx, `
			SELECT s.id, s.team_id, t.name, s.round, s.status,
			       COALESCE(s.external_deck_url,''), COALESCE(s.repo_url,''), COALESCE(s.demo_url,''),
			       s.problem_summary, s.agentic_approach, s.is_late, s.submitted_at,s.late_allowed_until,
                coalesce(`+canExtendDraftSQL+`,false)
			FROM hackathon_submissions s
            JOIN hackathon_campuses c ON c.id=s.campus_id JOIN hackathon_editions e ON e.id=c.edition_id
			JOIN teams t ON t.id = s.team_id
			WHERE s.campus_id = $1 AND s.round = $2
			ORDER BY s.submitted_at DESC NULLS LAST, t.name ASC
		`, campusID, round)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var it subRow
			if sErr := rows.Scan(&it.ID, &it.TeamID, &it.TeamName, &it.Round, &it.Status, &it.ExternalDeckURL, &it.RepoURL, &it.DemoURL, &it.ProblemSummary, &it.AgenticApproach, &it.IsLate, &it.SubmittedAt, &it.LateAllowedUntil, &it.CanExtend); sErr != nil {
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"submissions": items})
}

func (h *Handler) listCampusTeams(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	campusID, err := httputil.ParseUUIDParam(r, "campusId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	type teamRow struct {
		TeamID            uuid.UUID  `json:"teamId"`
		TeamName          string     `json:"teamName"`
		JoinCode          string     `json:"joinCode"`
		MemberCount       int        `json:"memberCount"`
		TrackStatus       string     `json:"trackStatus"`
		DirectEntryReason string     `json:"directEntryReason"`
		DemoSlotOrder     *int       `json:"demoSlotOrder"`
		DemoRoom          string     `json:"demoRoom"`
		DemoStartsAt      *time.Time `json:"demoStartsAt"`
		ConfirmBy         *time.Time `json:"confirmBy"`
		Released          bool       `json:"released"`
	}
	items := make([]teamRow, 0, 50)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonViewSubmits); cErr != nil {
			return cErr
		}
		rows, qErr := tx.Query(ctx, `
			SELECT t.id, t.name, COALESCE(t.join_code,''),
			       (SELECT count(*) FROM public.hackathon_roster(t.id)),
			       COALESCE(tm.track_status, 'REGISTERED'),
			       COALESCE(tm.direct_entry_reason, ''),
			       tm.demo_slot_order, COALESCE(tm.demo_room, ''),tm.demo_starts_at,coalesce(tm.reserve_until,e.r2_confirm_by),
coalesce(tm.track_status='R2_DECLINED' OR (tm.track_status IN ('SHORTLISTED','BYPASSED_DIRECT') AND coalesce(tm.reserve_until,e.r2_confirm_by)<=now()),false)
FROM hackathon_campuses c JOIN hackathon_editions e ON e.id=c.edition_id
JOIN teams t ON t.event_id = c.event_id AND t.deleted_at IS NULL
			LEFT JOIN hackathon_team_meta tm ON tm.team_id = t.id
			WHERE c.id = $1
			ORDER BY tm.demo_slot_order ASC NULLS LAST, t.name ASC
		`, campusID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var it teamRow
			if sErr := rows.Scan(&it.TeamID, &it.TeamName, &it.JoinCode, &it.MemberCount, &it.TrackStatus, &it.DirectEntryReason, &it.DemoSlotOrder, &it.DemoRoom, &it.DemoStartsAt, &it.ConfirmBy, &it.Released); sErr != nil {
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"teams": items})
}

func (h *Handler) approveDirectEntry(w http.ResponseWriter, r *http.Request) {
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
		TeamID uuid.UUID `json:"teamId"`
		Reason string    `json:"reason"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	reason := strings.TrimSpace(body.Reason)
	if utf8.RuneCountInString(reason) < 5 {
		httputil.HandleError(w, httputil.BadRequest("A clear approval reason (min 5 chars) is required"))
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, fErr := h.loadEditionFest(ctx, tx, editionID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonDirectEntry); cErr != nil {
			return cErr
		}
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text,6))`, campusID.String()+judging.Round1PPT); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))`, body.TeamID.String()); err != nil {
			return err
		}
		var linked bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM hackathon_campuses c JOIN teams t ON t.event_id=c.event_id JOIN hackathon_editions e ON e.id=c.edition_id WHERE c.edition_id=$1 AND c.id=$2 AND t.id=$3 AND t.deleted_at IS NULL AND e.status='ACTIVE' AND c.current_phase IN ('REGISTRATION','R1_SUBMISSION','R1_EVAL')
AND c.shortlist_target_max>1 AND (SELECT count(*) FROM public.hackathon_roster(t.id)) BETWEEN e.team_min AND e.team_max
AND NOT EXISTS(SELECT FROM hackathon_team_meta WHERE campus_id=c.id AND direct_entry_approved_at IS NOT NULL)
AND NOT EXISTS(SELECT FROM hackathon_submissions WHERE team_id=t.id AND round='ROUND_1_PPT' AND status IN ('SUBMITTED','LOCKED','LATE'))
AND NOT EXISTS(SELECT FROM fest_results WHERE event_id=c.event_id AND kind='SHORTLIST' AND status='PUBLISHED'))`, editionID, campusID, body.TeamID).Scan(&linked); err != nil {
			return err
		}
		if !linked {
			return httputil.BadRequest("Direct entry requires a complete registered roster before PPT submission and room for a direct entry and a ranked team")
		}
		tag, uErr := tx.Exec(ctx, `
			INSERT INTO hackathon_team_meta (
				team_id, edition_id, campus_id, track_status,
				direct_entry_reason, direct_entry_approved_by, direct_entry_approved_at, updated_at
			) VALUES ($1,$2,$3,'BYPASSED_DIRECT',$4,$5,now(),now())
			ON CONFLICT (team_id) DO UPDATE SET
				track_status = 'BYPASSED_DIRECT',
				direct_entry_reason = EXCLUDED.direct_entry_reason,
				direct_entry_approved_by = EXCLUDED.direct_entry_approved_by,
				direct_entry_approved_at = now(),
				updated_at = now()
			WHERE hackathon_team_meta.campus_id=$3 AND hackathon_team_meta.edition_id=$2 AND hackathon_team_meta.track_status IN ('FORMING','REGISTERED','R1_SUBMITTED','WAITLISTED')
		`, body.TeamID, editionID, campusID, reason, uid)
		if uErr == nil && tag.RowsAffected() != 1 {
			return httputil.Conflict("STATUS_CHANGED", "Direct entry unavailable in this state")
		}
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"trackStatus": "BYPASSED_DIRECT"})
}

func (h *Handler) grantLateOverride(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	campusID, err := httputil.ParseUUIDParam(r, "campusId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	editionID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	subID, err := httputil.ParseUUIDParam(r, "subId")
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
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonManageCampus); cErr != nil {
			return cErr
		}
		if strings.TrimSpace(body.Reason) == "" {
			return httputil.BadRequest("Override reason required")
		}
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text,4))", campusID.String()); err != nil {
			return err
		}
		tag, uErr := tx.Exec(ctx, `
 UPDATE hackathon_submissions s SET late_override_by=$2,late_override_reason=$3,late_allowed_until=greatest(clock_timestamp(),
 CASE WHEN s.round='ROUND_1_PPT' THEN e.r1_closes_at ELSE least(c.phase_ends_at,c.hackathon_ends_at,c.hackathon_starts_at+interval '510 minutes') END)+interval '30 minutes',updated_at=now()
 FROM hackathon_campuses c JOIN hackathon_editions e ON e.id=c.edition_id
 WHERE s.id=$1 AND s.campus_id=$4 AND c.id=s.campus_id AND e.id=$5 AND `+canExtendDraftSQL, subID, uid, strings.TrimSpace(body.Reason), campusID, editionID)
		if uErr == nil && tag.RowsAffected() != 1 {
			return httputil.Conflict("NOT_DRAFT", "An extension requires a draft, no live extension and an open submission stage")
		}
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) controlPhaseTimer(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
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
		ExpectedPhase   string `json:"expectedPhase"`
		NoAwardReason   string `json:"noAwardReason"`
		Phase           string `json:"phase"`
		DurationMinutes int    `json:"durationMinutes"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	phase := strings.ToUpper(strings.TrimSpace(body.Phase))
	if !validPhase(phase) {
		httputil.HandleError(w, httputil.BadRequest("Invalid phase"))
		return
	}
	var endsAt *time.Time
	if body.DurationMinutes < 0 || body.DurationMinutes > 1440 {
		httputil.HandleError(w, httputil.BadRequest("Duration must be within a day"))
		return
	}
	editionID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var eventID uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var matches bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM hackathon_campuses WHERE id=$1 AND edition_id=$2)`, campusID, editionID).Scan(&matches); err != nil {
			return err
		}
		if !matches {
			return httputil.NotFound("Campus outside this edition")
		}
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonControlTimer); cErr != nil {
			return cErr
		}
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text,4))", campusID.String()); err != nil {
			return err
		}
		var current string
		var now time.Time
		var start, stop, existing *time.Time
		var ready bool
		if err := tx.QueryRow(ctx, `SELECT c.current_phase,clock_timestamp(),c.hackathon_starts_at,c.hackathon_ends_at,c.phase_ends_at,
public.hackathon_stage_ready(c.id,$2)
FROM hackathon_campuses c JOIN hackathon_editions e ON e.id=c.edition_id WHERE c.id=$1 AND e.status='ACTIVE' FOR UPDATE OF c`, campusID, phase).Scan(&current, &now, &start, &stop, &existing, &ready); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return httputil.Conflict("INACTIVE", "Activate the edition first")
			}
			return err
		}
		reason := strings.TrimSpace(body.NoAwardReason)
		if reason != "" {
			if err := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); err != nil {
				return err
			}
			if phase != "COMPLETED" || current != body.ExpectedPhase || len([]rune(reason)) < 10 || len([]rune(reason)) > 500 {
				return httputil.BadRequest("Refresh the stage and give a reason of 10–500 characters")
			}
			if err := closeWithoutAward(ctx, tx, campusID, uid, current, reason); err != nil {
				return err
			}
		} else if !ready || current != body.ExpectedPhase || !nextPhase(current, phase) {
			return httputil.Conflict("PHASE_BLOCKED", "Refresh the campus. Check the next phase, submissions, deadlines, published results, invitations and appeals.")
		}
		if phase == "HACKING" {
			if start != nil && now.Before(*start) || stop != nil && !now.Before(*stop) {
				return httputil.Conflict("BUILD_WINDOW", "Check the configured build window")
			}
			if start == nil || stop == nil || !now.Before(start.Add(510*time.Minute)) {
				return httputil.Conflict("BUILD_WINDOW", "Build window has ended")
			}
			deadline := start.Add(510 * time.Minute)
			endsAt = &deadline
		}
		if body.DurationMinutes > 0 && phase != "COMPLETED" && phase != "HACKING" && phase != "FINAL_SUBMISSION" {
			end := now.Add(time.Duration(body.DurationMinutes) * time.Minute)
			endsAt = &end
		}
		if phase == "HACKING" && stop != nil && endsAt.After(*stop) {
			endsAt = stop
		}
		if phase == "FINAL_SUBMISSION" {
			endsAt = existing
			if endsAt == nil {
				endsAt = stop
			}
			if start != nil {
				capEnd := start.Add(510 * time.Minute)
				if endsAt == nil || capEnd.Before(*endsAt) {
					endsAt = &capEnd
				}
			}
			if stop != nil && (endsAt == nil || stop.Before(*endsAt)) {
				endsAt = stop
			}
		}
		if err := tx.QueryRow(ctx, `
 UPDATE hackathon_campuses
 SET current_phase = $2, phase_started_at = $3, phase_ends_at = $4,
			    phase_paused_at = NULL, phase_paused_remaining_sec = NULL, updated_at = now()
			WHERE id = $1
			RETURNING event_id
		`, campusID, phase, now, endsAt).Scan(&eventID); err != nil {
			return err
		}
		// NOTIFY is delivered on commit to event listeners on every replica.
		_, err := tx.Exec(ctx, `SELECT pg_notify($1,json_build_object('type','hackathon.phase','campusId',$2::uuid,'phase',$3::text,'phaseEndsAt',$4::timestamptz)::text)`, realtime.BuildEventChannel(eventID), campusID, phase, endsAt)
		return err
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"phase": phase, "phaseEndsAt": endsAt})
}

func (h *Handler) upsertTwist(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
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
		Title     string    `json:"title"`
		Body      string    `json:"body"`
		ReleaseAt time.Time `json:"releaseAt"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, _, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); cErr != nil {
			return cErr
		}
		_, uErr := tx.Exec(ctx, `
			INSERT INTO hackathon_twists (campus_id, title, body, release_at, updated_by, updated_at)
			VALUES ($1,$2,$3,$4,$5,now())
			ON CONFLICT (campus_id) DO UPDATE SET
				title = EXCLUDED.title, body = EXCLUDED.body, release_at = EXCLUDED.release_at,
				updated_by = EXCLUDED.updated_by, updated_at = now()
		`, campusID, strings.TrimSpace(body.Title), strings.TrimSpace(body.Body), body.ReleaseAt, uid)
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) updateDemoSchedule(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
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
		Slots []struct {
			TeamID    uuid.UUID  `json:"teamId"`
			SlotOrder int        `json:"slotOrder"`
			Room      string     `json:"room"`
			StartsAt  *time.Time `json:"startsAt"`
			EndsAt    *time.Time `json:"endsAt"`
		} `json:"slots"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonManageCampus); cErr != nil {
			return cErr
		}
		editionID, err := httputil.ParseUUIDParam(r, "id")
		if err != nil {
			return err
		}
		if len(body.Slots) == 0 || len(body.Slots) > 200 {
			return httputil.BadRequest("Provide 1 to 200 demo slots")
		}
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text,4))`, campusID.String()); err != nil {
			return err
		}
		ids := make([]uuid.UUID, 0, len(body.Slots))
		orders := make([]int32, 0, len(body.Slots))
		rooms := make([]string, 0, len(body.Slots))
		starts := make([]time.Time, 0, len(body.Slots))
		ends := make([]time.Time, 0, len(body.Slots))
		for _, s := range body.Slots {
			if s.SlotOrder < 1 || s.SlotOrder > 10000 || strings.TrimSpace(s.Room) == "" || s.StartsAt == nil || s.EndsAt == nil || !s.StartsAt.Before(*s.EndsAt) {
				return httputil.BadRequest("Check demo order, room, start and end")
			}
			ids = append(ids, s.TeamID)
			orders = append(orders, int32(s.SlotOrder))
			rooms = append(rooms, strings.TrimSpace(s.Room))
			starts = append(starts, *s.StartsAt)
			ends = append(ends, *s.EndsAt)
		}
		tag, err := tx.Exec(ctx, `
 UPDATE hackathon_team_meta
				 AS m SET demo_slot_order=d.ord,demo_room=d.room,demo_starts_at=d.starts,demo_ends_at=d.ends,updated_at=now()
FROM (SELECT unnest($1::uuid[]) AS id,unnest($2::integer[]) AS ord,unnest($3::text[]) AS room,unnest($4::timestamptz[]) AS starts,unnest($5::timestamptz[]) AS ends) d
JOIN hackathon_campuses c ON c.id=$6 JOIN hackathon_editions e ON e.id=c.edition_id
WHERE m.team_id=d.id AND m.campus_id=c.id AND e.id=$7 AND e.status='ACTIVE' AND c.current_phase<>'COMPLETED' AND m.track_status IN ('R2_CONFIRMED','R2_CHECKED_IN','FINAL_SUBMITTED')`, ids, orders, rooms, starts, ends, campusID, editionID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != int64(len(ids)) {
			return httputil.Conflict("INVALID_DEMO", "Check team eligibility, campus and duplicate slots")
		}
		var conflict bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM hackathon_team_meta a JOIN hackathon_team_meta b ON b.campus_id=a.campus_id AND a.team_id<b.team_id WHERE a.campus_id=$1 AND (a.demo_slot_order=b.demo_slot_order OR (lower(a.demo_room)=lower(b.demo_room) AND a.demo_starts_at<b.demo_ends_at AND b.demo_starts_at<a.demo_ends_at)))`, campusID).Scan(&conflict); err != nil {
			return err
		}
		if conflict {
			return httputil.Conflict("DEMO_CONFLICT", "That order or room time is already taken")
		}
		_, err = tx.Exec(ctx, `INSERT INTO notifications(id,user_id,title,body,type,metadata,idempotency_key)
SELECT gen_random_uuid(),r.user_id,'Demo scheduled',m.demo_room||' · '||to_char(m.demo_starts_at AT TIME ZONE 'Asia/Kolkata','DD Mon HH24:MI')||' IST','TEKRON_HACKATHON',
jsonb_build_object('schema_version',1,'routing',jsonb_build_object('target','/tekron/hackathon/me?edition='||e.slug)),
'demo:'||m.team_id::text||':'||r.user_id::text||':'||m.updated_at::text
FROM hackathon_team_meta m JOIN hackathon_editions e ON e.id=m.edition_id CROSS JOIN LATERAL public.hackathon_roster(m.team_id) r WHERE m.team_id=ANY($1::uuid[])`, ids)
		return err
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, struct {
		Updated int `json:"updated"`
	}{len(body.Slots)})
}

func (h *Handler) listMealSlots(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	campusID, err := httputil.ParseUUIDParam(r, "campusId")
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
	type slotDTO struct {
		ID      uuid.UUID `json:"id"`
		Code    string    `json:"code"`
		Label   string    `json:"label"`
		Claimed int       `json:"claimed"`
	}
	items := make([]slotDTO, 0, 6)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var matches bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM hackathon_campuses WHERE id=$1 AND edition_id=$2)`, campusID, editionID).Scan(&matches); err != nil {
			return err
		}
		if !matches {
			return httputil.NotFound("Campus outside this edition")
		}
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonManageMeals); cErr != nil {
			return cErr
		}
		rows, qErr := tx.Query(ctx, `
			SELECT s.id, s.code, s.label,
			       (SELECT COUNT(*)::int FROM hackathon_meal_claims mc WHERE mc.slot_id = s.id)
			FROM hackathon_meal_slots s WHERE s.campus_id = $1 ORDER BY s.created_at ASC
		`, campusID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var it slotDTO
			if sErr := rows.Scan(&it.ID, &it.Code, &it.Label, &it.Claimed); sErr != nil {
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"slots": items})
}

func (h *Handler) createMealSlot(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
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
		Code     string     `json:"code"`
		Label    string     `json:"label"`
		OpensAt  *time.Time `json:"opensAt"`
		ClosesAt *time.Time `json:"closesAt"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	editionID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var id uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var matches bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM hackathon_campuses WHERE id=$1 AND edition_id=$2)`, campusID, editionID).Scan(&matches); err != nil {
			return err
		}
		if !matches {
			return httputil.NotFound("Campus outside this edition")
		}
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonManageMeals); cErr != nil {
			return cErr
		}
		if body.OpensAt == nil || body.ClosesAt == nil || !body.OpensAt.Before(*body.ClosesAt) {
			return httputil.BadRequest("Choose a meal opening and closing time")
		}
		return tx.QueryRow(ctx, `
 INSERT INTO hackathon_meal_slots (campus_id, code, label,opens_at,closes_at) VALUES ($1,$2,$3,$4,$5)
			ON CONFLICT (campus_id, code) DO UPDATE SET label = EXCLUDED.label,opens_at=excluded.opens_at,closes_at=excluded.closes_at
			RETURNING id
		`, campusID, strings.ToLower(strings.TrimSpace(body.Code)), strings.TrimSpace(body.Label), body.OpensAt, body.ClosesAt).Scan(&id)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"id": id})
}

func (h *Handler) claimMeal(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		SlotID      uuid.UUID `json:"slotId"`
		TicketToken string    `json:"ticketToken"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	editionID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	var regID uuid.UUID
	var attendeeName string
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var campusID uuid.UUID
		if sErr := tx.QueryRow(ctx, `SELECT ms.campus_id FROM hackathon_meal_slots ms WHERE ms.id=$1 AND EXISTS (SELECT FROM hackathon_campuses c WHERE c.id=ms.campus_id AND c.edition_id=$2) AND (opens_at IS NULL OR now()>=opens_at) AND (closes_at IS NULL OR now()<closes_at) FOR SHARE`, body.SlotID, editionID).Scan(&campusID); sErr != nil {
			if errors.Is(sErr, pgx.ErrNoRows) {
				return httputil.NotFound("Meal slot not found")
			}
			return sErr
		}
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonManageMeals); cErr != nil {
			return cErr
		}
		qErr := tx.QueryRow(ctx, `
			SELECT * FROM public.hackathon_ticket($1,$2)
		`, campusID, strings.TrimSpace(body.TicketToken)).Scan(&regID, &attendeeName)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("No matching registered ticket for this campus")
		}
		if qErr != nil {
			return qErr
		}
		tag, iErr := tx.Exec(ctx, `
			INSERT INTO hackathon_meal_claims (slot_id, registration_id, claimed_by)
			VALUES ($1,$2,$3)
			ON CONFLICT (slot_id, registration_id) DO NOTHING
		`, body.SlotID, regID, uid)
		if iErr != nil {
			return iErr
		}
		if tag.RowsAffected() == 0 {
			return httputil.Conflict("MEAL_ALREADY_CLAIMED", fmt.Sprintf("%s has already claimed this meal", attendeeName))
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"registrationId": regID, "attendeeName": attendeeName})
}

func (h *Handler) listRepReports(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	campusID, err := httputil.ParseUUIDParam(r, "campusId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	type reportDTO struct {
		ID         uuid.UUID `json:"id"`
		ReportType string    `json:"reportType"`
		Severity   string    `json:"severity"`
		Summary    string    `json:"summary"`
		Status     string    `json:"status"`
		Resolution string    `json:"resolution"`
		AuthorName string    `json:"authorName"`
		CreatedAt  time.Time `json:"createdAt"`
	}
	items := make([]reportDTO, 0, 20)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonViewSubmits); cErr != nil {
			return cErr
		}
		rows, qErr := tx.Query(ctx, `
			SELECT rr.id, rr.report_type, rr.severity, rr.summary, rr.status,
			       COALESCE(rr.resolution,''), COALESCE(u.full_name, u.email), rr.created_at
			FROM hackathon_rep_reports rr
			JOIN users u ON u.id = rr.author_user_id
			WHERE rr.campus_id = $1
			ORDER BY rr.created_at DESC
		`, campusID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var it reportDTO
			if sErr := rows.Scan(&it.ID, &it.ReportType, &it.Severity, &it.Summary, &it.Status, &it.Resolution, &it.AuthorName, &it.CreatedAt); sErr != nil {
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"reports": items})
}

func (h *Handler) createRepReport(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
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
		ReportType string `json:"reportType"`
		Severity   string `json:"severity"`
		Summary    string `json:"summary"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	editionID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if body.Severity == "" {
		body.Severity = "INFO"
	}
	ctx := r.Context()
	var id uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonRepReport) != nil &&
			h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition) != nil {
			return httputil.Forbidden("Only campus reps or central organisers can submit rep reports")
		}
		return tx.QueryRow(ctx, `
			INSERT INTO hackathon_rep_reports (campus_id, author_user_id, report_type, severity, summary)
SELECT c.id,$2,$3,$4,$5 FROM hackathon_campuses c JOIN hackathon_editions e ON e.id=c.edition_id
WHERE c.id=$1 AND e.id=$6 AND e.status='ACTIVE' RETURNING id
`, campusID, uid, strings.ToUpper(strings.TrimSpace(body.ReportType)), strings.ToUpper(strings.TrimSpace(body.Severity)), strings.TrimSpace(body.Summary), editionID).Scan(&id)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"id": id})
}

func (h *Handler) updateRepReport(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	reportID, err := httputil.ParseUUIDParam(r, "reportId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Status     string `json:"status"`
		Resolution string `json:"resolution"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var campusID uuid.UUID
		if qErr := tx.QueryRow(ctx, `SELECT campus_id FROM hackathon_rep_reports WHERE id = $1`, reportID).Scan(&campusID); qErr != nil {
			return qErr
		}
		festID, _, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); cErr != nil {
			return cErr
		}
		_, uErr := tx.Exec(ctx, `
			UPDATE hackathon_rep_reports SET status = $2, resolution = $3, updated_at = now() WHERE id = $1
		`, reportID, strings.ToUpper(strings.TrimSpace(body.Status)), strings.TrimSpace(body.Resolution))
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) getMyWinnerLogistics(w http.ResponseWriter, r *http.Request) {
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
	ctx := r.Context()
	out := make(map[string]any, 10)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var vStatus, pStatus, aStatus, tStatus, emName, emPhone, arrivalMode string
		var aReq, showcase, locked bool
		qErr := tx.QueryRow(ctx, `
			SELECT wl.verification_status, wl.tekron_pass_status, wl.accommodation_required,
			       wl.accommodation_status, wl.travel_status, wl.emergency_contact_name,
			       wl.emergency_contact_phone, wl.showcase_opt_in,coalesce(wl.arrival_mode,''),wl.locked_at IS NOT NULL
			FROM hackathon_winner_logistics wl
			JOIN event_registrations er ON er.team_id = wl.team_id AND er.user_id = $2
			WHERE wl.team_id = $1 AND er.deleted_at IS NULL
		`, teamID, uid).Scan(&vStatus, &pStatus, &aReq, &aStatus, &tStatus, &emName, &emPhone, &showcase, &arrivalMode, &locked)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("No winner logistics record for this team")
		}
		if qErr != nil {
			return qErr
		}
		out["locked"] = locked
		out["verificationStatus"] = vStatus
		out["tekronPassStatus"] = pStatus
		out["accommodationRequired"] = aReq
		out["accommodationStatus"] = aStatus
		out["travelStatus"] = tStatus
		out["emergencyContactName"] = emName
		out["emergencyContactPhone"] = emPhone
		out["showcaseOptIn"] = showcase
		out["arrivalMode"] = arrivalMode
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) updateMyWinnerLogistics(w http.ResponseWriter, r *http.Request) {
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
	var body struct {
		Documents []struct {
			UserID uuid.UUID `json:"userId"`
			URL    string    `json:"url"`
		} `json:"documents"`
		EmergencyContactName  string     `json:"emergencyContactName"`
		EmergencyContactPhone string     `json:"emergencyContactPhone"`
		ArrivalMode           string     `json:"arrivalMode"`
		ArrivalAt             *time.Time `json:"arrivalAt"`
		DepartureAt           *time.Time `json:"departureAt"`
		ShowcaseOptIn         bool       `json:"showcaseOptIn"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		editionID, campusID, lErr := h.ensureTeamLeader(ctx, tx, teamID, uid)
		if lErr != nil {
			return lErr
		}
		var logisticsID uuid.UUID
		err := tx.QueryRow(ctx, `
			SELECT wl.id FROM hackathon_winner_logistics wl JOIN hackathon_editions e ON e.id=wl.edition_id
			JOIN hackathon_team_meta m ON m.team_id=wl.team_id AND m.track_status='WINNER'
			WHERE wl.team_id=$1 AND wl.edition_id=$2 AND wl.campus_id=$3 AND wl.locked_at IS NULL AND wl.verification_status<>'VERIFIED'
			AND e.status='ACTIVE' AND (e.logistics_cutoff_at IS NULL OR now()<e.logistics_cutoff_at) FOR UPDATE OF wl
		`, teamID, editionID, campusID).Scan(&logisticsID)
		if errors.Is(err, pgx.ErrNoRows) {
			return httputil.Conflict("LOGISTICS_CLOSED", "Only published winners with an open logistics window can edit")
		}
		if err != nil {
			return err
		}
		ids := make([]uuid.UUID, 0, len(body.Documents))
		urls := make([]string, 0, len(body.Documents))
		seen := make(map[uuid.UUID]bool, len(body.Documents))
		for _, doc := range body.Documents {
			link, err := ValidateHTTPSURL(doc.URL, true)
			if err != nil {
				return err
			}
			if seen[doc.UserID] {
				return httputil.BadRequest("Duplicate member document")
			}
			seen[doc.UserID] = true
			ids = append(ids, doc.UserID)
			urls = append(urls, link)
		}
		if len(ids) > 0 {
			tag, err := tx.Exec(ctx, `INSERT INTO hackathon_winner_member_docs(logistics_id,user_id,id_doc_url,verified_full_name)
 SELECT $1,r.user_id,d.link,r.full_name FROM public.hackathon_roster($2) r JOIN (SELECT unnest($3::uuid[]) AS uid,unnest($4::text[]) AS link) d ON d.uid=r.user_id
 ON CONFLICT(logistics_id,user_id) DO UPDATE SET id_doc_url=excluded.id_doc_url,verified=false`, logisticsID, teamID, ids, urls)
			if err != nil {
				return err
			}
			if tag.RowsAffected() != int64(len(ids)) {
				return httputil.BadRequest("Invalid team member")
			}
		}
		_, err = tx.Exec(ctx, `UPDATE hackathon_winner_logistics SET emergency_contact_name=$2,emergency_contact_phone=$3,arrival_mode=$4,
 arrival_at=coalesce($5,arrival_at),departure_at=coalesce($6,departure_at),showcase_opt_in=$7,updated_at=now(),
 verification_status=CASE WHEN NOT EXISTS(SELECT FROM public.hackathon_roster(team_id) r WHERE NOT EXISTS(
 SELECT FROM hackathon_winner_member_docs d WHERE d.logistics_id=$1 AND d.user_id=r.user_id AND d.id_doc_url IS NOT NULL)) THEN 'DOCS_SUBMITTED' ELSE 'PENDING' END
 WHERE id=$1`, logisticsID, strings.TrimSpace(body.EmergencyContactName), strings.TrimSpace(body.EmergencyContactPhone), strings.TrimSpace(body.ArrivalMode), body.ArrivalAt, body.DepartureAt, body.ShowcaseOptIn)
		return err
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) listWinnerLogistics(w http.ResponseWriter, r *http.Request) {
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
	type rowDTO struct {
		TeamID                uuid.UUID  `json:"teamId"`
		TeamName              string     `json:"teamName"`
		CampusName            string     `json:"campusName"`
		VerificationStatus    string     `json:"verificationStatus"`
		TekronPassStatus      string     `json:"tekronPassStatus"`
		AccommodationRequired bool       `json:"accommodationRequired"`
		AccommodationStatus   string     `json:"accommodationStatus"`
		TravelStatus          string     `json:"travelStatus"`
		ShowcaseOptIn         bool       `json:"showcaseOptIn"`
		EmergencyContactName  string     `json:"emergencyContactName"`
		EmergencyContactPhone string     `json:"emergencyContactPhone"`
		ArrivalMode           string     `json:"arrivalMode"`
		ArrivalAt             *time.Time `json:"arrivalAt"`
		DepartureAt           *time.Time `json:"departureAt"`
		Documents             []struct {
			Name string `json:"name"`
			URL  string `json:"url"`
		} `json:"documents"`
	}
	items := make([]rowDTO, 0, 8)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, fErr := h.loadEditionFest(ctx, tx, editionID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonWinnerLogistic); cErr != nil {
			return cErr
		}
		rows, qErr := tx.Query(ctx, `
			SELECT wl.team_id, t.name, c.display_name, wl.verification_status, wl.tekron_pass_status,
			       wl.accommodation_required, wl.accommodation_status, wl.travel_status, wl.showcase_opt_in,coalesce(wl.emergency_contact_name,''),coalesce(wl.emergency_contact_phone,''),coalesce(wl.arrival_mode,''),wl.arrival_at,wl.departure_at,coalesce((SELECT jsonb_agg(jsonb_build_object('name',d.verified_full_name,'url',d.id_doc_url)) FROM hackathon_winner_member_docs d WHERE d.logistics_id=wl.id),'[]'::jsonb)
			FROM hackathon_winner_logistics wl
			JOIN teams t ON t.id = wl.team_id
			JOIN hackathon_campuses c ON c.id = wl.campus_id
			WHERE wl.edition_id = $1
			ORDER BY c.sort_order ASC
		`, editionID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var it rowDTO
			if sErr := rows.Scan(&it.TeamID, &it.TeamName, &it.CampusName, &it.VerificationStatus, &it.TekronPassStatus, &it.AccommodationRequired, &it.AccommodationStatus, &it.TravelStatus, &it.ShowcaseOptIn, &it.EmergencyContactName, &it.EmergencyContactPhone, &it.ArrivalMode, &it.ArrivalAt, &it.DepartureAt, &it.Documents); sErr != nil {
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"winners": items})
}

func (h *Handler) updateStaffWinnerLogistics(w http.ResponseWriter, r *http.Request) {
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
	teamID, err := httputil.ParseUUIDParam(r, "teamId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		VerificationStatus   *string `json:"verificationStatus"`
		TekronPassStatus     *string `json:"tekronPassStatus"`
		AccommodationStatus  *string `json:"accommodationStatus"`
		AccommodationDetails *string `json:"accommodationDetails"`
		TravelStatus         *string `json:"travelStatus"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, fErr := h.loadEditionFest(ctx, tx, editionID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonWinnerLogistic); cErr != nil {
			return cErr
		}
		if body.VerificationStatus != nil && *body.VerificationStatus != "VERIFIED" && *body.VerificationStatus != "ISSUE" {
			return httputil.BadRequest("Only leaders can submit documents")
		}
		tag, uErr := tx.Exec(ctx, `
 UPDATE hackathon_winner_logistics AS l SET
				verification_status = COALESCE($2, verification_status),
				tekron_pass_status = COALESCE($3, tekron_pass_status),
				accommodation_status = COALESCE($4, accommodation_status),
				accommodation_details = COALESCE($5, accommodation_details),
				travel_status = COALESCE($6, travel_status),
				verified_by = CASE WHEN $2 = 'VERIFIED' THEN $7 ELSE verified_by END,
				verified_at = CASE WHEN $2 = 'VERIFIED' THEN now() ELSE verified_at END,
				updated_at = now()
			WHERE l.team_id=$1 AND l.edition_id=$8 AND l.locked_at IS NULL AND EXISTS(SELECT FROM hackathon_editions WHERE id=$8 AND status='ACTIVE')
AND ($2 IS DISTINCT FROM 'VERIFIED' OR (l.verification_status='DOCS_SUBMITTED' AND EXISTS(SELECT FROM public.hackathon_roster($1))
AND NOT EXISTS(SELECT FROM public.hackathon_roster($1) r WHERE NOT EXISTS(SELECT FROM hackathon_winner_member_docs d WHERE d.logistics_id=l.id AND d.user_id=r.user_id AND d.id_doc_url LIKE 'https://%'))))
AND ($2 IS DISTINCT FROM 'ISSUE' OR (l.tekron_pass_status='PENDING' AND l.accommodation_status<>'CONFIRMED' AND l.travel_status NOT IN ('BOOKED','CONFIRMED')))
AND ($4::text IS NULL OR (l.accommodation_required AND $4 IN ('PENDING','CONFIRMED','CANCELLED')))
AND (l.tekron_pass_status<>'ISSUED' OR coalesce($3,l.tekron_pass_status)='ISSUED')
AND (l.accommodation_status<>'CONFIRMED' OR coalesce($4,l.accommodation_status)='CONFIRMED')
AND (l.travel_status NOT IN ('BOOKED','CONFIRMED') OR coalesce($6,l.travel_status) IN ('BOOKED','CONFIRMED'))
AND (($3::text IS NULL AND $4::text IS NULL AND $6::text IS NULL) OR (l.verification_status='VERIFIED' AND $2::text IS NULL AND public.hackathon_award_ready(l.team_id)))
		`, teamID, body.VerificationStatus, body.TekronPassStatus, body.AccommodationStatus, body.AccommodationDetails, body.TravelStatus, uid, editionID)
		if uErr == nil && tag.RowsAffected() != 1 {
			return httputil.Conflict("NOT_VERIFIABLE", "Check submitted documents, verification, the appeal window and any open appeals before fulfillment")
		}
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) listAppeals(w http.ResponseWriter, r *http.Request) {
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
	type appealDTO struct {
		ID         uuid.UUID `json:"id"`
		TeamName   string    `json:"teamName"`
		CampusName string    `json:"campusName"`
		Round      string    `json:"round"`
		Reason     string    `json:"reason"`
		Status     string    `json:"status"`
		Resolution string    `json:"resolution"`
		CreatedAt  time.Time `json:"createdAt"`
	}
	items := make([]appealDTO, 0, 12)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, fErr := h.loadEditionFest(ctx, tx, editionID)
		if fErr != nil {
			return fErr
		}
		subj, err := festauthz.LoadSubject(ctx, tx, uid)
		if err != nil {
			return err
		}
		if !festauthz.CapabilitySnapshot(subj, festID)[string(festauthz.CapHackathonViewSubmits)] {
			return httputil.Forbidden("No campus access")
		}
		rows, qErr := tx.Query(ctx, `
			SELECT a.id, t.name, c.display_name, a.round, a.reason, a.status, COALESCE(a.resolution,''), a.created_at
			FROM hackathon_appeals a
			JOIN teams t ON t.id = a.team_id
			JOIN hackathon_campuses c ON c.id = a.campus_id
			WHERE c.edition_id = $1 AND public.hackathon_scope(c.id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR'])
   ORDER BY a.created_at DESC
		`, editionID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var it appealDTO
			if sErr := rows.Scan(&it.ID, &it.TeamName, &it.CampusName, &it.Round, &it.Reason, &it.Status, &it.Resolution, &it.CreatedAt); sErr != nil {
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"appeals": items})
}

func (h *Handler) resolveAppeal(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	appealID, err := httputil.ParseUUIDParam(r, "appealId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Status     string `json:"status"`
		Resolution string `json:"resolution"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var campusID uuid.UUID
		if qErr := tx.QueryRow(ctx, `SELECT campus_id FROM hackathon_appeals WHERE id = $1`, appealID).Scan(&campusID); qErr != nil {
			return qErr
		}
		festID, _, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); cErr != nil {
			return cErr
		}
		status := strings.ToUpper(strings.TrimSpace(body.Status))
		reason := strings.TrimSpace(body.Resolution)
		if !slices.Contains([]string{"REVIEWING", "RESOLVED", "REJECTED"}, status) || utf8.RuneCountInString(reason) < 10 {
			return httputil.BadRequest("Record the review decision in at least 10 characters")
		}
		tag, err := tx.Exec(ctx, `UPDATE hackathon_appeals SET status=$2,resolution=$3,resolved_by=$4,updated_at=now() WHERE id=$1 AND status IN ('OPEN','REVIEWING')`, appealID, status, reason, uid)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return httputil.Conflict("CLOSED", "This appeal is already closed")
		}
		_, err = tx.Exec(ctx, `INSERT INTO notifications(id,user_id,title,body,type,metadata,idempotency_key)
SELECT gen_random_uuid(),r.user_id,'Hackathon appeal · '||a.status,a.resolution,'TEKRON_HACKATHON',
jsonb_build_object('schema_version',1,'routing',jsonb_build_object('target','/tekron/hackathon/me?edition='||e.slug)),
'appeal:'||a.id::text||':'||r.user_id::text||':'||a.updated_at::text FROM hackathon_appeals a JOIN hackathon_campuses c ON c.id=a.campus_id JOIN hackathon_editions e ON e.id=c.edition_id CROSS JOIN LATERAL public.hackathon_roster(a.team_id) r WHERE a.id=$1`, appealID)
		return err
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) authorizeBroadcast(ctx context.Context, tx pgx.Tx, uid, editionID uuid.UUID, campus *uuid.UUID) error {
	festID, err := h.loadEditionFest(ctx, tx, editionID)
	if err != nil {
		return err
	}
	var deptID *uuid.UUID
	if campus != nil {
		if err := tx.QueryRow(ctx, `SELECT ev.department_id FROM hackathon_campuses c JOIN events ev ON ev.id=c.event_id
			WHERE c.id=$1 AND c.edition_id=$2 AND ev.fest_id=$3 AND ev.deleted_at IS NULL`, campus, editionID, festID).Scan(&deptID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return httputil.BadRequest("Invalid campus")
			}
			return fmt.Errorf("load broadcast campus: %w", err)
		}
	}
	return h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonBroadcast)
}

func (h *Handler) listBroadcasts(w http.ResponseWriter, r *http.Request) {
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
	if audience := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("audience"))); audience != "" {
		var campus *uuid.UUID
		if r.URL.Query().Has("campusId") {
			id, err := uuid.Parse(r.URL.Query().Get("campusId"))
			if err != nil {
				httputil.HandleError(w, httputil.BadRequest("Invalid campus"))
				return
			}
			campus = &id
		}
		var preview struct {
			Count int `json:"recipientCount"`
		}
		err = database.WithUserContextReadOnlyTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
			if err := h.authorizeBroadcast(ctx, tx, uid, editionID, campus); err != nil {
				return err
			}
			return tx.QueryRow(ctx, "SELECT count(*) FROM public.hackathon_broadcast_users($1,$2,$3)", editionID, campus, audience).Scan(&preview.Count)
		})
		if err != nil {
			httputil.HandleError(w, err)
			return
		}
		w.Header().Set("Cache-Control", "private, no-store")
		httputil.WriteJSON(w, http.StatusOK, preview)
		return
	}
	type bDTO struct {
		ID             uuid.UUID  `json:"id"`
		CampusID       *uuid.UUID `json:"campusId"`
		Audience       string     `json:"audience"`
		Subject        string     `json:"subject"`
		Body           string     `json:"body"`
		RecipientCount int        `json:"recipientCount"`
		SentAt         time.Time  `json:"sentAt"`
	}
	items := make([]bDTO, 0, 20)
	var campus *uuid.UUID
	if raw := r.URL.Query().Get("campusId"); raw != "" {
		id, parseErr := uuid.Parse(raw)
		if parseErr != nil {
			httputil.HandleError(w, httputil.BadRequest("Invalid campus"))
			return
		}
		campus = &id
	}
	err = database.WithUserContextReadOnlyTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if err := h.authorizeBroadcast(ctx, tx, uid, editionID, campus); err != nil {
			return err
		}
		rows, qErr := tx.Query(ctx, `
			SELECT id, campus_id, audience, subject, body, recipient_count, sent_at
			FROM hackathon_broadcasts WHERE edition_id = $1 AND ($2::uuid IS NULL OR campus_id=$2 OR campus_id IS NULL) ORDER BY sent_at DESC LIMIT 50
  `, editionID, campus)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var it bDTO
			if sErr := rows.Scan(&it.ID, &it.CampusID, &it.Audience, &it.Subject, &it.Body, &it.RecipientCount, &it.SentAt); sErr != nil {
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
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"broadcasts": items})
}

func (h *Handler) createBroadcast(w http.ResponseWriter, r *http.Request) {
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
		CampusID *uuid.UUID `json:"campusId"`
		Audience string     `json:"audience"`
		Subject  string     `json:"subject"`
		Body     string     `json:"body"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	id, err := uuid.Parse(r.Header.Get("Idempotency-Key"))
	if err != nil || id == uuid.Nil {
		httputil.HandleError(w, httputil.BadRequest("Provide a UUID Idempotency-Key for this broadcast"))
		return
	}
	audience := strings.ToUpper(strings.TrimSpace(body.Audience))
	subject := strings.TrimSpace(body.Subject)
	message := strings.TrimSpace(body.Body)
	if strings.ContainsAny(subject, "\r\n") || utf8.RuneCountInString(subject) < 3 || utf8.RuneCountInString(subject) > 160 || utf8.RuneCountInString(message) < 3 || utf8.RuneCountInString(message) > 4000 {
		httputil.HandleError(w, httputil.BadRequest("Enter a subject (3–160 characters) and message (3–4000 characters)"))
		return
	}
	delivery := broadcastDelivery{ID: id}
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if err := h.authorizeBroadcast(ctx, tx, uid, editionID, body.CampusID); err != nil {
			return err
		}
		return delivery.enqueue(ctx, tx, broadcastRequest{Edition: editionID, Sender: uid, Campus: body.CampusID, Audience: audience, Subject: subject, Message: message})
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, delivery)
}

type broadcastDelivery struct {
	ID         uuid.UUID `json:"id"`
	Recipients int       `json:"recipientCount"`
}

type broadcastRequest struct {
	Edition, Sender            uuid.UUID
	Campus                     *uuid.UUID
	Audience, Subject, Message string
}

func (delivery *broadcastDelivery) enqueue(ctx context.Context, tx pgx.Tx, request broadcastRequest) error {
	id, uid, editionID := delivery.ID, request.Sender, request.Edition
	audience, subject, message := request.Audience, request.Subject, request.Message
	// Serialize retries before creating either kind of delivery. The broadcast PK
	// is also the durable request key, so a lost response can be replayed.
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text, 7951))", id.String()); err != nil {
		return fmt.Errorf("lock broadcast: %w", err)
	}
	var matches bool
	lookupErr := tx.QueryRow(ctx, `SELECT recipient_count, coalesce(sent_by=$2 AND edition_id=$3 AND campus_id IS NOT DISTINCT FROM $4::uuid
			AND audience=$5 AND subject=$6 AND body=$7,false) FROM hackathon_broadcasts WHERE id=$1`, id, uid, editionID, request.Campus, audience, subject, message).Scan(&delivery.Recipients, &matches)
	if lookupErr == nil {
		if !matches {
			return httputil.Conflict("BROADCAST_KEY_REUSED", "Request key already used for a different broadcast")
		}
		return nil
	}
	if !errors.Is(lookupErr, pgx.ErrNoRows) {
		return fmt.Errorf("load previous broadcast: %w", lookupErr)
	}
	err := tx.QueryRow(ctx, `
			WITH audience_users AS MATERIALIZED (SELECT * FROM public.hackathon_broadcast_users($1,$2,$5)),
			notices AS (INSERT INTO notifications(id,user_id,title,body,type,metadata,idempotency_key)
			SELECT gen_random_uuid(),user_id,$3,$4,'TEKRON_HACKATHON',jsonb_build_object('schema_version',1,'routing',jsonb_build_object('target','/tekron/hackathon/me')),
			'hackb:'||$6::text||':'||user_id::text FROM audience_users),
			emails AS (INSERT INTO jobs(kind,payload,run_at) SELECT 'email.send',jsonb_build_object(
			'category','HACKATHON_BROADCAST','recipientId',user_id,'title',$3::text,'message',$4::text,'idempotencyKey','hackb:'||$6::text||':'||user_id::text),now() FROM audience_users)
			SELECT count(*) FROM audience_users
		`, editionID, request.Campus, subject, message, audience, id.String()).Scan(&delivery.Recipients)
	if err != nil {
		return err
	}
	if delivery.Recipients == 0 {
		return httputil.Conflict("EMPTY_AUDIENCE", "No matching recipients")
	}
	_, err = tx.Exec(ctx, `INSERT INTO hackathon_broadcasts(id,edition_id,campus_id,audience,subject,body,recipient_count,sent_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, id, editionID, request.Campus, audience, subject, message, delivery.Recipients, uid)
	return err
}

func (h *Handler) exportCampusCSV(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	campusID, err := httputil.ParseUUIDParam(r, "campusId")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()

	type csvRow []string
	out := make([]csvRow, 0, 128)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, deptID, fErr := h.loadCampusScope(ctx, tx, campusID)
		if fErr != nil {
			return fErr
		}
		if cErr := h.requireCap(ctx, tx, uid, festID, deptID, festauthz.CapHackathonViewSubmits); cErr != nil {
			return cErr
		}
		rows, qErr := tx.Query(ctx, `
			SELECT t.name, COALESCE(tm.track_status,'REGISTERED'),
			       COALESCE(s1.status,'MISSING'), COALESCE(s1.external_deck_url,''),
			       COALESCE(s2.status,'MISSING'), COALESCE(s2.repo_url,''), COALESCE(s2.demo_url,'')
			FROM hackathon_campuses c
			JOIN teams t ON t.event_id = c.event_id
			LEFT JOIN hackathon_team_meta tm ON tm.team_id = t.id
			LEFT JOIN hackathon_submissions s1 ON s1.team_id = t.id AND s1.round = 'ROUND_1_PPT'
			LEFT JOIN hackathon_submissions s2 ON s2.team_id = t.id AND s2.round = 'ROUND_2_FINAL'
			WHERE c.id = $1
			ORDER BY t.name ASC
		`, campusID)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var name, ts, r1s, r1u, r2s, r2r, r2d string
			if sErr := rows.Scan(&name, &ts, &r1s, &r1u, &r2s, &r2r, &r2d); sErr != nil {
				return sErr
			}
			out = append(out, csvRow{
				sanitizeCSVCell(name), sanitizeCSVCell(ts),
				sanitizeCSVCell(r1s), sanitizeCSVCell(r1u),
				sanitizeCSVCell(r2s), sanitizeCSVCell(r2r), sanitizeCSVCell(r2d),
			})
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="hackathon-campus-export.csv"`)
	if _, err := w.Write([]byte("\xef\xbb\xbf")); err != nil {
		return
	}
	cw := csv.NewWriter(w)
	if err := cw.Write([]string{"Team Name", "Track Status", "R1 Status", "R1 Deck URL", "R2 Status", "R2 Repo URL", "R2 Demo URL"}); err != nil {
		return
	}
	for _, row := range out {
		if err := cw.Write(row); err != nil {
			return
		}
	}
	cw.Flush()
	if err := cw.Error(); err != nil {
		slog.WarnContext(ctx, "CSV download interrupted", "error", err)
	}
}

// A campus with no qualifying entry cannot publish a fictitious winner to finish.
func closeWithoutAward(ctx context.Context, tx pgx.Tx, campus, actor uuid.UUID, stage, reason string) error {
	round := judging.Round1PPT
	switch stage {
	case "REGISTRATION", "R1_SUBMISSION", "R1_EVAL", "SHORTLISTED":
	case "HACKING", "FINAL_SUBMISSION", "DEMOS", "JUDGING":
		round = judging.Round2Final
	default:
		return httputil.Conflict("PHASE_BLOCKED", "This stage cannot close without an award")
	}
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text,6))", campus.String()+round); err != nil {
		return err
	}
	var allowed bool
	err := tx.QueryRow(ctx, `
 SELECT NOT EXISTS(SELECT FROM hackathon_appeals WHERE campus_id=c.id AND status IN ('OPEN','REVIEWING'))
 AND NOT EXISTS(SELECT FROM fest_results WHERE event_id=c.event_id AND status='PUBLISHED'
   AND (kind='FINAL' OR now()<published_at+make_interval(mins=>e.appeal_window_minutes)))
 AND NOT EXISTS(SELECT FROM hackathon_submissions WHERE campus_id=c.id AND status='DRAFT' AND late_allowed_until>now())
 AND CASE WHEN c.current_phase='SHORTLISTED' THEN now()>=e.r2_confirm_by AND NOT EXISTS(
   SELECT FROM hackathon_team_meta WHERE campus_id=c.id AND (track_status IN ('R2_CONFIRMED','R2_CHECKED_IN') OR reserve_until>now()))
 ELSE (CASE WHEN $2='ROUND_1_PPT' THEN now()>=e.r1_closes_at AND NOT EXISTS(SELECT FROM fest_results WHERE event_id=c.event_id AND kind='SHORTLIST' AND status='PUBLISHED')
    ELSE now()>=least(c.hackathon_ends_at,c.phase_ends_at,c.hackathon_starts_at+interval '510 minutes') END)
 AND (NOT EXISTS(SELECT FROM hackathon_submissions WHERE campus_id=c.id AND round=$2 AND status IN ('SUBMITTED','LOCKED','LATE'))
 OR (public.hackathon_ready(c.id,$2) AND NOT EXISTS(SELECT FROM hackathon_submissions s WHERE s.campus_id=c.id AND s.round=$2 AND s.status IN ('SUBMITTED','LOCKED','LATE') AND public.hackathon_team_eligible(s.team_id,$2))))
 END FROM hackathon_campuses c JOIN hackathon_editions e ON e.id=c.edition_id WHERE c.id=$1`, campus, round).Scan(&allowed)
	if err != nil {
		return err
	}
	if !allowed {
		return httputil.Conflict("AWARD_REQUIRED", "Check eligible entries, reviews, deadlines, confirmed teams and appeals")
	}
	if _, err := tx.Exec(ctx, "UPDATE hackathon_campuses SET no_award_reason=$2 WHERE id=$1", campus, reason); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,new_state)
 VALUES($1,'HACKATHON_NO_AWARD','HACKATHON_CAMPUS',$2,jsonb_build_object('stage',$3::text,'reason',$4::text))`, actor, campus, stage, reason)
	return err
}
