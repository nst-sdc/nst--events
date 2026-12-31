// Package hackathon implements the NST x Tekron multi-campus Agentic AI hackathon
// (editions, dynamic separate campuses, problem statements, URL-only submissions,
// SRC direct-entry approvals, 12-hr hack-day phase timer, twist reveal, meals,
// mentor queue, winner logistics, outstation rep reports, broadcasts, and CSV exports).
package hackathon

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/judging"
)

// Handler serves public, participant, mentor, rep, and staff hackathon endpoints.
type Handler struct{ pool *database.AppPool }

// NewHandler constructs a hackathon HTTP handler backed by pool.
func NewHandler(pool *database.AppPool) *Handler { return &Handler{pool: pool} }

// MountRoutes registers public, participant, mentor, rep, and central/campus staff routes under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	// Public discovery routes
	r.Get("/hackathons/{slug}", h.getPublicEdition)
	r.Get("/hackathons/{slug}/problem-statements", h.listPublicProblemStatements)
	r.Get("/hackathons/{slug}/winners", h.listPublicWinners)

	// Authenticated participant routes
	r.With(authn).Get("/me/hackathons/{slug}", h.getMyHackathon)
	r.With(authn).Post("/hackathon/teams/{teamId}/problem-statement", h.selectProblemStatement)
	r.With(authn).Post("/hackathon/teams/{teamId}/rsvp", h.submitR2RSVP)
	r.With(authn).Put("/hackathon/teams/{teamId}/submissions/{round}", h.saveSubmissionDraft)
	r.With(authn).Post("/hackathon/teams/{teamId}/submissions/{round}/submit", h.submitSubmission)
	r.With(authn).Get("/hackathon/campuses/{campusId}/twist", h.getTwist)
	r.With(authn).Post("/hackathon/teams/{teamId}/appeals", h.createAppeal)
	r.With(authn).Post("/hackathon/campuses/{campusId}/mentor-requests", h.createMentorRequest)
	r.With(authn).Get("/hackathon/teams/{teamId}/winner-logistics", h.getMyWinnerLogistics)
	r.With(authn).Put("/hackathon/teams/{teamId}/winner-logistics", h.updateMyWinnerLogistics)

	// Mentor queue routes
	r.With(authn).Get("/staff/mentor/queue", h.listMentorQueue)
	r.With(authn).Post("/staff/mentor/requests/{id}/claim", h.claimMentorRequest)
	r.With(authn).Post("/staff/mentor/requests/{id}/release", h.releaseMentorRequest)
	r.With(authn).Post("/staff/mentor/requests/{id}/resolve", h.resolveMentorRequest)

	// Staff / organiser / central / rep routes
	r.With(authn).Get("/staff/hackathons", h.listStaffEditions)
	r.With(authn).Post("/staff/hackathons", h.createEdition)
	r.With(authn).Patch("/staff/hackathons/{id}", h.updateEdition)
	r.With(authn).Post("/staff/hackathons/{id}/campuses", h.upsertCampus)
	r.With(authn).Get("/staff/hackathons/{id}/problem-statements", h.listStaffProblemStatements)
	r.With(authn).Post("/staff/hackathons/{id}/problem-statements", h.upsertProblemStatement)
	r.With(authn).Delete("/staff/hackathons/{id}/problem-statements/{psId}", h.deleteProblemStatement)
	r.With(authn).Get("/staff/hackathons/{id}/overview", h.getEditionOverview)
	r.With(authn).Get("/staff/hackathons/{id}/automation", h.getAutomation)
	r.With(authn).Patch("/staff/hackathons/{id}/automation", h.updateAutomation)
	r.With(authn).Get("/staff/hackathons/{id}/campuses/{campusId}/submissions", h.listCampusSubmissions)
	r.With(authn).Get("/staff/hackathons/{id}/campuses/{campusId}/teams", h.listCampusTeams)
	r.With(authn).Post("/staff/hackathons/{id}/campuses/{campusId}/direct-entry", h.approveDirectEntry)
	r.With(authn).Post("/staff/hackathons/{id}/campuses/{campusId}/submissions/{subId}/late-override", h.grantLateOverride)
	r.With(authn).Post("/staff/hackathons/{id}/campuses/{campusId}/phase", h.controlPhaseTimer)
	r.With(authn).Put("/staff/hackathons/{id}/campuses/{campusId}/twist", h.upsertTwist)
	r.With(authn).Put("/staff/hackathons/{id}/campuses/{campusId}/demo-schedule", h.updateDemoSchedule)
	r.With(authn).Get("/staff/hackathons/{id}/campuses/{campusId}/meal-slots", h.listMealSlots)
	r.With(authn).Post("/staff/hackathons/{id}/campuses/{campusId}/meal-slots", h.createMealSlot)
	r.With(authn).Post("/staff/hackathons/{id}/meal-claim", h.claimMeal)
	r.With(authn).Get("/staff/hackathons/{id}/campuses/{campusId}/rep-reports", h.listRepReports)
	r.With(authn).Post("/staff/hackathons/{id}/campuses/{campusId}/rep-reports", h.createRepReport)
	r.With(authn).Patch("/staff/hackathons/rep-reports/{reportId}", h.updateRepReport)
	r.With(authn).Get("/staff/hackathons/{id}/winner-logistics", h.listWinnerLogistics)
	r.With(authn).Patch("/staff/hackathons/{id}/winner-logistics/{teamId}", h.updateStaffWinnerLogistics)
	r.With(authn).Get("/staff/hackathons/{id}/appeals", h.listAppeals)
	r.With(authn).Patch("/staff/hackathons/appeals/{appealId}", h.resolveAppeal)
	r.With(authn).Get("/staff/hackathons/{id}/broadcasts", h.listBroadcasts)
	r.With(authn).Post("/staff/hackathons/{id}/broadcasts", h.createBroadcast)
	r.With(authn).Get("/staff/hackathons/{id}/campuses/{campusId}/export.csv", h.exportCampusCSV)
}

// ValidateHTTPSURL ensures user-supplied submission links use https:// and have a non-empty host.
func ValidateHTTPSURL(raw string, required bool) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		if required {
			return "", httputil.BadRequest("A valid https:// URL is required")
		}
		return "", nil
	}
	if utf8.RuneCountInString(trimmed) > 1000 {
		return "", httputil.BadRequest("URL is too long (max 1000 characters)")
	}
	u, err := url.Parse(trimmed)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil {
		return "", httputil.BadRequest("Only valid https:// URLs are allowed")
	}
	return u.String(), nil
}

func (h *Handler) requireCap(ctx context.Context, tx pgx.Tx, userID, festID uuid.UUID, deptID *uuid.UUID, capability festauthz.Capability) error {
	subj, err := festauthz.LoadSubject(ctx, tx, userID)
	if err != nil {
		return err
	}
	if !festauthz.Allow(subj, capability, festauthz.Target{FestID: festID, DepartmentID: deptID}) {
		return httputil.Forbidden("Insufficient permissions for this hackathon action")
	}
	return nil
}

func (h *Handler) getPublicEdition(w http.ResponseWriter, r *http.Request) {
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	if slug == "" {
		httputil.HandleError(w, httputil.BadRequest("slug is required"))
		return
	}
	ctx := r.Context()

	type campusDTO struct {
		ID                 uuid.UUID  `json:"id"`
		EventID            uuid.UUID  `json:"eventId"`
		EventSlug          string     `json:"eventSlug"`
		EventStartsAt      time.Time  `json:"eventStartsAt"`
		EventEndsAt        time.Time  `json:"eventEndsAt"`
		Code               string     `json:"code"`
		DisplayName        string     `json:"displayName"`
		IsOutstation       bool       `json:"isOutstation"`
		ShortlistTargetMin int        `json:"shortlistTargetMin"`
		ShortlistTargetMax int        `json:"shortlistTargetMax"`
		HackathonStartsAt  *time.Time `json:"hackathonStartsAt"`
		HackathonEndsAt    *time.Time `json:"hackathonEndsAt"`
		CurrentPhase       string     `json:"currentPhase"`
		PhaseEndsAt        *time.Time `json:"phaseEndsAt"`
		TeamCount          int        `json:"teamCount"`
		SubmittedCount     int        `json:"submittedCount"`
	}
	type editionDTO struct {
		ID                uuid.UUID           `json:"id"`
		FestID            uuid.UUID           `json:"festId"`
		Slug              string              `json:"slug"`
		Name              string              `json:"name"`
		Theme             string              `json:"theme"`
		Description       string              `json:"description"`
		TeamMin           int                 `json:"teamMin"`
		TeamMax           int                 `json:"teamMax"`
		RegOpensAt        *time.Time          `json:"regOpensAt"`
		RegClosesAt       *time.Time          `json:"regClosesAt"`
		R1OpensAt         *time.Time          `json:"r1OpensAt"`
		R1ClosesAt        *time.Time          `json:"r1ClosesAt"`
		R1EvalOpensAt     *time.Time          `json:"r1EvalOpensAt"`
		R1EvalClosesAt    *time.Time          `json:"r1EvalClosesAt"`
		R2ConfirmBy       *time.Time          `json:"r2ConfirmBy"`
		LogisticsCutoffAt *time.Time          `json:"logisticsCutoffAt"`
		Rubrics           []judging.RubricDef `json:"rubrics"`
		Status            string              `json:"status"`
		Campuses          []campusDTO         `json:"campuses"`
		FestStartsAt      *time.Time          `json:"festStartsAt"`
		FestEndsAt        *time.Time          `json:"festEndsAt"`
		ProblemCount      int                 `json:"problemCount"`
	}

	var out editionDTO
	err := database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		qErr := tx.QueryRow(ctx, `
			SELECT id, fest_id, slug, name, theme, description, team_min, team_max,
			       reg_opens_at, reg_closes_at, r1_opens_at, r1_closes_at,
			       r1_eval_opens_at, r1_eval_closes_at, r2_confirm_by, logistics_cutoff_at, status,
            (SELECT starts_at FROM fests WHERE id=hackathon_editions.fest_id AND status='PUBLISHED'),
            (SELECT ends_at FROM fests WHERE id=hackathon_editions.fest_id AND status='PUBLISHED')
			FROM hackathon_editions
			WHERE status='ACTIVE' AND (($1 <> 'current' AND hackathon_editions.slug=$1)
			OR ($1='current' AND fest_id IN (SELECT f.id FROM fests f WHERE f.slug='tekron')))
			ORDER BY created_at DESC,id LIMIT 1
		`, slug).Scan(
			&out.ID, &out.FestID, &out.Slug, &out.Name, &out.Theme, &out.Description,
			&out.TeamMin, &out.TeamMax, &out.RegOpensAt, &out.RegClosesAt,
			&out.R1OpensAt, &out.R1ClosesAt, &out.R1EvalOpensAt, &out.R1EvalClosesAt,
			&out.R2ConfirmBy, &out.LogisticsCutoffAt, &out.Status, &out.FestStartsAt, &out.FestEndsAt,
		)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Hackathon edition not found")
		}
		if qErr != nil {
			return fmt.Errorf("load edition: %w", qErr)
		}

		out.Rubrics = make([]judging.RubricDef, 0, 2)
		for _, round := range []string{judging.Round1PPT, judging.Round2Final} {
			rub, err := judging.ReadRubric(ctx, tx, out.ID, round)
			if err != nil {
				return err
			}
			out.Rubrics = append(out.Rubrics, rub)
		}
		out.Campuses = make([]campusDTO, 0, 4)
		rows, rErr := tx.Query(ctx, `
			SELECT c.id, c.event_id, COALESCE(ev.slug, 'hackathon-' || c.code), ev.start_time, ev.end_time, c.code, c.display_name,
			       c.is_outstation, c.shortlist_target_min, c.shortlist_target_max,
			       c.hackathon_starts_at, c.hackathon_ends_at, c.current_phase, c.phase_ends_at,
			       counts.teams,counts.submitted
			FROM hackathon_campuses c JOIN events ev ON ev.id=c.event_id AND ev.fest_visibility='PUBLISHED' AND ev.deleted_at IS NULL
			CROSS JOIN LATERAL public.hackathon_public_counts(c.id) counts(teams,submitted)
			WHERE c.edition_id = $1
			ORDER BY c.sort_order ASC, c.display_name ASC
		`, out.ID)
		if rErr != nil {
			return fmt.Errorf("list campuses: %w", rErr)
		}
		defer rows.Close()
		for rows.Next() {
			var c campusDTO
			if sErr := rows.Scan(
				&c.ID, &c.EventID, &c.EventSlug, &c.EventStartsAt, &c.EventEndsAt, &c.Code, &c.DisplayName,
				&c.IsOutstation, &c.ShortlistTargetMin, &c.ShortlistTargetMax,
				&c.HackathonStartsAt, &c.HackathonEndsAt, &c.CurrentPhase, &c.PhaseEndsAt,
				&c.TeamCount, &c.SubmittedCount,
			); sErr != nil {
				return sErr
			}
			out.Campuses = append(out.Campuses, c)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `SELECT COUNT(*)::int FROM hackathon_problem_statements WHERE edition_id = $1 AND active = true`, out.ID).Scan(&out.ProblemCount)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=30")
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"edition": out})
}

type psDTO struct {
	ID                   uuid.UUID `json:"id"`
	Code                 string    `json:"code"`
	Domain               string    `json:"domain"`
	Title                string    `json:"title"`
	Description          string    `json:"description"`
	DemoTest             string    `json:"demoTest"`
	ExpectedCapabilities []string  `json:"expectedCapabilities"`
	APIGuidelines        string    `json:"apiGuidelines"`
	MaxTeamsPerCampus    *int      `json:"maxTeamsPerCampus"`
}

func (h *Handler) listStaffProblemStatements(w http.ResponseWriter, r *http.Request) {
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
	items := make([]psDTO, 0, 12)
	err = database.WithUserContextReadOnlyTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		festID, err := h.loadEditionFest(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := h.requireCap(ctx, tx, uid, festID, nil, festauthz.CapHackathonManageEdition); err != nil {
			return err
		}
		return readProblems(ctx, tx, &items, "", &id)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"problemStatements": items})
}
func readProblems(ctx context.Context, tx pgx.Tx, items *[]psDTO, slug string, staffEdition *uuid.UUID) error {
	rows, qErr := tx.Query(ctx, `
			SELECT ps.id, ps.code, ps.domain, ps.title, ps.description, ps.demo_test,
			       ps.expected_capabilities, ps.api_guidelines, ps.max_teams_per_campus
			FROM hackathon_problem_statements ps
			JOIN hackathon_editions e ON e.id = ps.edition_id
			WHERE ((e.slug = $1 AND e.status='ACTIVE') OR e.id=$2) AND ps.active = true
			ORDER BY ps.sort_order ASC, ps.code ASC
		`, slug, staffEdition)
	if qErr != nil {
		return qErr
	}
	defer rows.Close()
	for rows.Next() {
		var p psDTO
		if sErr := rows.Scan(&p.ID, &p.Code, &p.Domain, &p.Title, &p.Description, &p.DemoTest, &p.ExpectedCapabilities, &p.APIGuidelines, &p.MaxTeamsPerCampus); sErr != nil {
			return sErr
		}
		*items = append(*items, p)
	}
	return rows.Err()
}
func (h *Handler) listPublicProblemStatements(w http.ResponseWriter, r *http.Request) {
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	ctx := r.Context()
	items := make([]psDTO, 0, 12)
	err := database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		return readProblems(ctx, tx, &items, slug, nil)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=30")
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"problemStatements": items})
}

func (h *Handler) listPublicWinners(w http.ResponseWriter, r *http.Request) {
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	ctx := r.Context()

	type winnerDTO struct {
		CampusCode  string     `json:"campusCode"`
		CampusName  string     `json:"campusName"`
		TeamID      uuid.UUID  `json:"teamId"`
		TeamName    string     `json:"teamName"`
		Placement   *int       `json:"placement"`
		Label       string     `json:"label"`
		PrizeNote   string     `json:"prizeNote"`
		PublishedAt *time.Time `json:"publishedAt"`
	}
	items := make([]winnerDTO, 0, 8)
	err := database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		rows, qErr := tx.Query(ctx, `
			SELECT * FROM public.hackathon_public_winners($1)
		`, slug)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var w winnerDTO
			if sErr := rows.Scan(&w.CampusCode, &w.CampusName, &w.TeamID, &w.TeamName, &w.Placement, &w.Label, &w.PrizeNote, &w.PublishedAt); sErr != nil {
				return sErr
			}
			items = append(items, w)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"winners": items})
}

func (h *Handler) getMyHackathon(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	slug := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "slug")))
	ctx := r.Context()

	type memberDTO struct {
		UserID    uuid.UUID `json:"userId"`
		FullName  string    `json:"fullName"`
		IsLeader  bool      `json:"isLeader"`
		CheckedIn bool      `json:"checkedIn"`
		IsMe      bool      `json:"isMe"`
	}
	type submissionDTO struct {
		ID                 uuid.UUID  `json:"id"`
		Round              string     `json:"round"`
		Status             string     `json:"status"`
		Version            int        `json:"version"`
		ProblemSummary     string     `json:"problemSummary"`
		TargetUsers        string     `json:"targetUsers"`
		SolutionSummary    string     `json:"solutionSummary"`
		AgenticApproach    string     `json:"agenticApproach"`
		ArchitectureNotes  string     `json:"architectureNotes"`
		TechStack          []string   `json:"techStack"`
		ImpactFeasibility  string     `json:"impactFeasibility"`
		Assumptions        string     `json:"assumptions"`
		ExternalDeckURL    string     `json:"externalDeckUrl"`
		RepoURL            string     `json:"repoUrl"`
		CommitSHA          string     `json:"commitSha"`
		DemoURL            string     `json:"demoUrl"`
		VideoURL           string     `json:"videoUrl"`
		FinalDeckURL       string     `json:"finalDeckUrl"`
		ThirdPartyAPIsUsed string     `json:"thirdPartyApisUsed"`
		SetupInstructions  string     `json:"setupInstructions"`
		LateAllowedUntil   *time.Time `json:"lateAllowedUntil"`
		IsLate             bool       `json:"isLate"`
		SubmittedAt        *time.Time `json:"submittedAt"`
	}
	type responseDTO struct {
		EditionID            uuid.UUID       `json:"editionId"`
		EditionName          string          `json:"editionName"`
		TeamMin              int             `json:"teamMin"`
		TeamMax              int             `json:"teamMax"`
		R1OpensAt            *time.Time      `json:"r1OpensAt"`
		R1ClosesAt           *time.Time      `json:"r1ClosesAt"`
		R2ConfirmBy          *time.Time      `json:"r2ConfirmBy"`
		RegOpensAt           *time.Time      `json:"regOpensAt"`
		RegClosesAt          *time.Time      `json:"regClosesAt"`
		R1EvalClosesAt       *time.Time      `json:"r1EvalClosesAt"`
		LogisticsCutoffAt    *time.Time      `json:"logisticsCutoffAt"`
		AllowLateR1          bool            `json:"allowLateR1"`
		HackathonStartsAt    *time.Time      `json:"hackathonStartsAt"`
		HackathonEndsAt      *time.Time      `json:"hackathonEndsAt"`
		EventSlug            string          `json:"eventSlug"`
		EventStartsAt        *time.Time      `json:"eventStartsAt"`
		EventEndsAt          *time.Time      `json:"eventEndsAt"`
		PSLocked             bool            `json:"psLocked"`
		ShortlistAppealUntil *time.Time      `json:"shortlistAppealUntil"`
		FinalAppealUntil     *time.Time      `json:"finalAppealUntil"`
		HasTeam              bool            `json:"hasTeam"`
		TeamID               *uuid.UUID      `json:"teamId"`
		TeamName             string          `json:"teamName"`
		JoinCode             string          `json:"joinCode"`
		IsLeader             bool            `json:"isLeader"`
		CampusID             *uuid.UUID      `json:"campusId"`
		CampusCode           string          `json:"campusCode"`
		CampusName           string          `json:"campusName"`
		CurrentPhase         string          `json:"currentPhase"`
		PhaseEndsAt          *time.Time      `json:"phaseEndsAt"`
		TrackStatus          string          `json:"trackStatus"`
		DirectReason         string          `json:"directEntryReason"`
		ProblemID            *uuid.UUID      `json:"problemStatementId"`
		APICreditRef         string          `json:"apiCreditRef"`
		DemoSlotOrder        *int            `json:"demoSlotOrder"`
		DemoStartsAt         *time.Time      `json:"demoStartsAt"`
		DemoRoom             string          `json:"demoRoom"`
		Members              []memberDTO     `json:"members"`
		Submissions          []submissionDTO `json:"submissions"`
		ServerTime           time.Time       `json:"serverTime"`
	}

	out := responseDTO{
		Members:     make([]memberDTO, 0, 4),
		Submissions: make([]submissionDTO, 0, 2),
		ServerTime:  time.Now().UTC(),
	}

	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		qErr := tx.QueryRow(ctx, `
			SELECT id, name, team_min, team_max, r1_opens_at, r1_closes_at, r2_confirm_by, reg_opens_at,reg_closes_at,r1_eval_closes_at,logistics_cutoff_at,allow_late_r1
			FROM hackathon_editions WHERE slug = $1 AND status='ACTIVE'
		`, slug).Scan(&out.EditionID, &out.EditionName, &out.TeamMin, &out.TeamMax, &out.R1OpensAt, &out.R1ClosesAt, &out.R2ConfirmBy, &out.RegOpensAt, &out.RegClosesAt, &out.R1EvalClosesAt, &out.LogisticsCutoffAt, &out.AllowLateR1)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Hackathon edition not found")
		}
		if qErr != nil {
			return qErr
		}

		var reserveUntil *time.Time
		var tid, cid uuid.UUID
		var leaderID uuid.UUID
		tErr := tx.QueryRow(ctx, `
			SELECT t.id, t.name, COALESCE(t.join_code, ''), t.leader_id,
			       c.id, c.code, c.display_name, c.current_phase, c.phase_ends_at,
			       COALESCE(tm.track_status, 'REGISTERED'),
			       COALESCE(tm.direct_entry_reason, ''),
			       tm.problem_statement_id,
			       COALESCE(tm.api_credit_ref, ''),
			       tm.demo_slot_order, tm.demo_starts_at, COALESCE(tm.demo_room, ''),tm.reserve_until,
                   c.hackathon_starts_at,c.hackathon_ends_at,(c.ps_locked OR coalesce(tm.ps_locked,false)),coalesce(ev.slug,''),ev.start_time,ev.end_time,
                   appeals.shortlist,appeals.final
			FROM event_registrations er
			JOIN hackathon_campuses c ON c.event_id = er.event_id AND c.edition_id = $2
			JOIN teams t ON t.id = er.team_id
            JOIN events ev ON ev.id=c.event_id
            LEFT JOIN LATERAL (
              SELECT max(f.published_at) FILTER (WHERE f.kind='SHORTLIST') + make_interval(mins=>e.appeal_window_minutes) AS shortlist,
                     max(f.published_at) FILTER (WHERE f.kind='FINAL') + make_interval(mins=>e.appeal_window_minutes) AS final
              FROM fest_results f JOIN hackathon_editions e ON e.id=c.edition_id
              WHERE f.event_id=c.event_id AND f.status='PUBLISHED' AND f.published_at<=now()
              GROUP BY e.appeal_window_minutes
            ) appeals ON true
			LEFT JOIN hackathon_team_meta tm ON tm.team_id = t.id
			WHERE er.user_id = $1 AND er.deleted_at IS NULL AND er.registration_status='REGISTERED' ORDER BY er.registered_at,er.id
			LIMIT 1
		`, uid, out.EditionID).Scan(
			&tid, &out.TeamName, &out.JoinCode, &leaderID,
			&cid, &out.CampusCode, &out.CampusName, &out.CurrentPhase, &out.PhaseEndsAt,
			&out.TrackStatus, &out.DirectReason, &out.ProblemID, &out.APICreditRef,
			&out.DemoSlotOrder, &out.DemoStartsAt, &out.DemoRoom, &reserveUntil, &out.HackathonStartsAt, &out.HackathonEndsAt, &out.PSLocked, &out.EventSlug, &out.EventStartsAt, &out.EventEndsAt, &out.ShortlistAppealUntil, &out.FinalAppealUntil,
		)
		if errors.Is(tErr, pgx.ErrNoRows) {
			return nil
		}
		if tErr != nil {
			return tErr
		}

		if reserveUntil != nil {
			out.R2ConfirmBy = reserveUntil
		}
		out.HasTeam = true
		out.TeamID = &tid
		out.CampusID = &cid
		out.IsLeader = leaderID == uid

		mRows, mErr := tx.Query(ctx, `
			SELECT user_id,full_name,checked_in FROM public.hackathon_roster($1) r(user_id,full_name,checked_in)
		`, tid)
		if mErr != nil {
			return mErr
		}
		defer mRows.Close()
		for mRows.Next() {
			var m memberDTO
			if sErr := mRows.Scan(&m.UserID, &m.FullName, &m.CheckedIn); sErr != nil {
				return sErr
			}
			m.IsLeader = m.UserID == leaderID
			m.IsMe = m.UserID == uid
			out.Members = append(out.Members, m)
		}
		if err := mRows.Err(); err != nil {
			return err
		}

		sRows, sErr := tx.Query(ctx, `
			SELECT id, round, status, version, problem_summary, target_users, solution_summary,
			       agentic_approach, architecture_notes, tech_stack, impact_feasibility, assumptions,
			       COALESCE(external_deck_url, ''), COALESCE(repo_url, ''), COALESCE(commit_sha, ''),
			       COALESCE(demo_url, ''), COALESCE(video_url, ''), COALESCE(final_deck_url, ''),
			       third_party_apis_used, setup_instructions, is_late, submitted_at,late_allowed_until
			FROM hackathon_submissions
			WHERE team_id = $1
			ORDER BY round ASC
		`, tid)
		if sErr != nil {
			return sErr
		}
		defer sRows.Close()
		for sRows.Next() {
			var s submissionDTO
			if scErr := sRows.Scan(
				&s.ID, &s.Round, &s.Status, &s.Version, &s.ProblemSummary, &s.TargetUsers, &s.SolutionSummary,
				&s.AgenticApproach, &s.ArchitectureNotes, &s.TechStack, &s.ImpactFeasibility, &s.Assumptions,
				&s.ExternalDeckURL, &s.RepoURL, &s.CommitSHA, &s.DemoURL, &s.VideoURL, &s.FinalDeckURL,
				&s.ThirdPartyAPIsUsed, &s.SetupInstructions, &s.IsLate, &s.SubmittedAt, &s.LateAllowedUntil,
			); scErr != nil {
				return scErr
			}
			out.Submissions = append(out.Submissions, s)
		}
		return sRows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httputil.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) ensureTeamLeader(ctx context.Context, tx pgx.Tx, teamID, userID uuid.UUID) (editionID, campusID uuid.UUID, err error) {
	var leaderID uuid.UUID
	qErr := tx.QueryRow(ctx, `
		SELECT t.leader_id, c.edition_id, c.id
		FROM teams t
		JOIN hackathon_campuses c ON c.event_id = t.event_id
		JOIN hackathon_editions e ON e.id=c.edition_id AND e.status='ACTIVE'
		WHERE t.id=$1 AND t.deleted_at IS NULL AND EXISTS(SELECT FROM event_registrations r WHERE r.team_id=t.id AND r.user_id=$2 AND r.registration_status='REGISTERED' AND r.deleted_at IS NULL)
	`, teamID, userID).Scan(&leaderID, &editionID, &campusID)
	if errors.Is(qErr, pgx.ErrNoRows) {
		return uuid.Nil, uuid.Nil, httputil.NotFound("Hackathon team not found")
	}
	if qErr != nil {
		return uuid.Nil, uuid.Nil, qErr
	}
	if leaderID != userID {
		return uuid.Nil, uuid.Nil, httputil.Forbidden("Only the team leader can perform this action")
	}
	return editionID, campusID, nil
}

func (h *Handler) selectProblemStatement(w http.ResponseWriter, r *http.Request) {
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
		ProblemStatementID uuid.UUID `json:"problemStatementId"`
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
		var psLocked bool
		if err := lockTeamSubmission(ctx, tx, campusID, teamID); err != nil {
			return err
		}
		if qErr := tx.QueryRow(ctx, `
 SELECT c.ps_locked OR coalesce(m.ps_locked,false) OR NOT (
   (c.current_phase IN ('REGISTRATION','R1_SUBMISSION') AND coalesce(m.track_status,'REGISTERED') IN ('FORMING','REGISTERED'))
   OR (c.current_phase IN ('CHECKIN','OPENING','PS_BRIEFING','HACKING','FINAL_SUBMISSION') AND coalesce(m.track_status,'') IN ('R2_CONFIRMED','R2_CHECKED_IN')))
 OR EXISTS(SELECT FROM hackathon_submissions s WHERE s.team_id=$2 AND s.status<>'DRAFT'
    AND (s.round='ROUND_2_FINAL' OR m.problem_statement_id IS NOT NULL))
 FROM hackathon_campuses c JOIN hackathon_editions e ON e.id=c.edition_id AND e.status='ACTIVE'
 LEFT JOIN hackathon_team_meta m ON m.team_id=$2 WHERE c.id=$1`, campusID, teamID).Scan(&psLocked); qErr != nil {
			return qErr
		}
		if psLocked {
			return httputil.Conflict("PS_LOCKED", "Problem statement selection is locked for this campus")
		}
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text,3))", body.ProblemStatementID.String()); err != nil {
			return err
		}
		var maxPerCampus *int
		psErr := tx.QueryRow(ctx, `
			SELECT max_teams_per_campus FROM hackathon_problem_statements
			WHERE id = $1 AND edition_id = $2 AND active = true
		`, body.ProblemStatementID, editionID).Scan(&maxPerCampus)
		if errors.Is(psErr, pgx.ErrNoRows) {
			return httputil.NotFound("Problem statement not found")
		}
		if psErr != nil {
			return psErr
		}
		if maxPerCampus != nil {
			var count int
			if cErr := tx.QueryRow(ctx, `
				SELECT public.hackathon_problem_usage($1,$2,$3)
			`, campusID, body.ProblemStatementID, teamID).Scan(&count); cErr != nil {
				return cErr
			}
			if count >= *maxPerCampus {
				return httputil.Conflict("PS_FULL", "This problem statement has reached its campus limit")
			}
		}
		_, uErr := tx.Exec(ctx, `
			INSERT INTO hackathon_team_meta (team_id, edition_id, campus_id, problem_statement_id, ps_selected_at, updated_at)
			VALUES ($1, $2, $3, $4, now(), now())
			ON CONFLICT (team_id) DO UPDATE SET
				problem_statement_id = EXCLUDED.problem_statement_id,
				ps_selected_at = now(),
				updated_at = now()
		`, teamID, editionID, campusID, body.ProblemStatementID)
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) submitR2RSVP(w http.ResponseWriter, r *http.Request) {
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
		Action string `json:"action"` // CONFIRM | DECLINE
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	nextStatus := ""
	switch strings.ToUpper(strings.TrimSpace(body.Action)) {
	case "CONFIRM":
		nextStatus = "R2_CONFIRMED"
	case "DECLINE":
		nextStatus = "R2_DECLINED"
	default:
		httputil.HandleError(w, httputil.BadRequest("action must be CONFIRM or DECLINE"))
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		editionID, campusID, lErr := h.ensureTeamLeader(ctx, tx, teamID, uid)
		if lErr != nil {
			return lErr
		}
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text,4))`, campusID.String()); err != nil {
			return err
		}
		var curStatus string
		var open bool
		if err := tx.QueryRow(ctx, `SELECT m.track_status,coalesce(clock_timestamp()<coalesce(m.reserve_until,e.r2_confirm_by),false)
FROM hackathon_team_meta m JOIN hackathon_campuses c ON c.id=m.campus_id JOIN hackathon_editions e ON e.id=c.edition_id
WHERE m.team_id=$1 AND e.id=$2 AND c.id=$3 AND e.status='ACTIVE' AND c.current_phase='SHORTLISTED' FOR UPDATE OF m`, teamID, editionID, campusID).Scan(&curStatus, &open); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return httputil.Conflict("NOT_SHORTLISTED", "Wait for the campus RSVP phase")
			}
			return err
		}
		if !open {
			return httputil.Conflict("DEADLINE_PASSED", "The Round 2 confirmation window has closed")
		}
		if curStatus != "SHORTLISTED" && curStatus != "R2_CONFIRMED" && curStatus != "R2_DECLINED" && curStatus != "BYPASSED_DIRECT" {
			return httputil.Conflict("NOT_SHORTLISTED", "Only shortlisted teams can confirm Round 2 attendance")
		}
		_, uErr := tx.Exec(ctx, `
			UPDATE hackathon_team_meta
			SET track_status = $2, r2_confirmed_at = now(), r2_confirmed_by = $3, updated_at = now()
			WHERE team_id = $1
		`, teamID, nextStatus, uid)
		return uErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"trackStatus": nextStatus})
}

type submissionInput struct {
	Version            *int     `json:"version"`
	ProblemSummary     string   `json:"problemSummary"`
	TargetUsers        string   `json:"targetUsers"`
	SolutionSummary    string   `json:"solutionSummary"`
	AgenticApproach    string   `json:"agenticApproach"`
	ArchitectureNotes  string   `json:"architectureNotes"`
	TechStack          []string `json:"techStack"`
	ImpactFeasibility  string   `json:"impactFeasibility"`
	Assumptions        string   `json:"assumptions"`
	ExternalDeckURL    string   `json:"externalDeckUrl"`
	RepoURL            string   `json:"repoUrl"`
	CommitSHA          string   `json:"commitSha"`
	DemoURL            string   `json:"demoUrl"`
	VideoURL           string   `json:"videoUrl"`
	FinalDeckURL       string   `json:"finalDeckUrl"`
	ThirdPartyAPIsUsed string   `json:"thirdPartyApisUsed"`
	SetupInstructions  string   `json:"setupInstructions"`
}

func (h *Handler) saveSubmissionDraft(w http.ResponseWriter, r *http.Request) {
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
	if round != "ROUND_1_PPT" && round != "ROUND_2_FINAL" {
		httputil.HandleError(w, httputil.BadRequest("round must be ROUND_1_PPT or ROUND_2_FINAL"))
		return
	}
	var in submissionInput
	if err := httputil.DecodeJSON(r, &in); err != nil {
		httputil.HandleError(w, err)
		return
	}
	deckURL, err := ValidateHTTPSURL(in.ExternalDeckURL, false)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	repoURL, err := ValidateHTTPSURL(in.RepoURL, false)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	demoURL, err := ValidateHTTPSURL(in.DemoURL, false)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	videoURL, err := ValidateHTTPSURL(in.VideoURL, false)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	finalDeckURL, err := ValidateHTTPSURL(in.FinalDeckURL, false)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if in.TechStack == nil {
		in.TechStack = []string{}
	}

	ctx := r.Context()
	if in.Version == nil || *in.Version < 0 {
		httputil.HandleError(w, httputil.BadRequest("Refresh your draft before saving"))
		return
	}
	var subID uuid.UUID
	var version int
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		editionID, campusID, lErr := h.ensureTeamLeader(ctx, tx, teamID, uid)
		if lErr != nil {
			return lErr
		}
		if wErr := h.checkSubmissionWindow(ctx, tx, teamID, editionID, campusID, round); wErr != nil {
			return wErr
		}
		return tx.QueryRow(ctx, `
			INSERT INTO hackathon_submissions (
				team_id, edition_id, campus_id, round, status,
				problem_summary, target_users, solution_summary, agentic_approach, architecture_notes,
				tech_stack, impact_feasibility, assumptions, external_deck_url,
				repo_url, commit_sha, demo_url, video_url, final_deck_url, third_party_apis_used, setup_instructions,
				updated_at
			) VALUES (
				$1,$2,$3,$4,'DRAFT',
				$5,$6,$7,$8,$9,$10,$11,$12,$13,
				$14,$15,$16,$17,$18,$19,$20, now()
			)
			ON CONFLICT (team_id, round) DO UPDATE SET
				problem_summary = EXCLUDED.problem_summary,
				target_users = EXCLUDED.target_users,
				solution_summary = EXCLUDED.solution_summary,
				agentic_approach = EXCLUDED.agentic_approach,
				architecture_notes = EXCLUDED.architecture_notes,
				tech_stack = EXCLUDED.tech_stack,
				impact_feasibility = EXCLUDED.impact_feasibility,
				assumptions = EXCLUDED.assumptions,
				external_deck_url = EXCLUDED.external_deck_url,
				repo_url = EXCLUDED.repo_url,
				commit_sha = EXCLUDED.commit_sha,
				demo_url = EXCLUDED.demo_url,
				video_url = EXCLUDED.video_url,
				final_deck_url = EXCLUDED.final_deck_url,
				third_party_apis_used = EXCLUDED.third_party_apis_used,
				setup_instructions = EXCLUDED.setup_instructions,
				version = hackathon_submissions.version + 1,
				updated_at = now()
			WHERE hackathon_submissions.status = 'DRAFT' AND hackathon_submissions.version=$21
			RETURNING id, version
		`, teamID, editionID, campusID, round,
			strings.TrimSpace(in.ProblemSummary), strings.TrimSpace(in.TargetUsers), strings.TrimSpace(in.SolutionSummary),
			strings.TrimSpace(in.AgenticApproach), strings.TrimSpace(in.ArchitectureNotes), in.TechStack,
			strings.TrimSpace(in.ImpactFeasibility), strings.TrimSpace(in.Assumptions), deckURL,
			repoURL, strings.TrimSpace(in.CommitSHA), demoURL, videoURL, finalDeckURL,
			strings.TrimSpace(in.ThirdPartyAPIsUsed), strings.TrimSpace(in.SetupInstructions), *in.Version,
		).Scan(&subID, &version)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httputil.HandleError(w, httputil.Conflict("SUBMISSION_LOCKED", "This draft changed or was submitted elsewhere. Refresh before editing."))
		return
	}
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"id": subID, "version": version, "status": "DRAFT"})
}

type submissionWindow struct {
	phase, status           string
	opens, closes, override *time.Time
	allowLate, checkedIn    bool
}

func (w submissionWindow) validate(now time.Time, round string) error {
	if w.opens != nil && now.Before(*w.opens) {
		return httputil.Conflict("WINDOW_NOT_OPEN", "Submission window is not open")
	}
	if round == "ROUND_1_PPT" {
		if w.phase != "REGISTRATION" && w.phase != "R1_SUBMISSION" {
			return httputil.Conflict("ROUND_CLOSED", "Round 1 is closed")
		}
	} else if round != "ROUND_2_FINAL" || (w.phase != "HACKING" && w.phase != "FINAL_SUBMISSION") ||
		(w.status != "R2_CONFIRMED" && w.status != "R2_CHECKED_IN") || !w.checkedIn {
		return httputil.Conflict("NOT_ELIGIBLE", "Round 2 requires a qualified, checked-in team during hack day")
	}
	if w.closes != nil && !now.Before(*w.closes) && (round != "ROUND_1_PPT" || !w.allowLate) && (w.override == nil || !now.Before(*w.override)) {
		return httputil.Conflict("DEADLINE_PASSED", "Submission deadline has passed")
	}
	return nil
}

func lockTeamSubmission(ctx context.Context, tx pgx.Tx, campusID, teamID uuid.UUID) error {
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock_shared(hashtextextended($1::text,4))", campusID.String()); err != nil {
		return err
	}
	// Serialize draft, submit and late-override transitions for this team only.
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))", teamID.String()); err != nil {
		return err
	}
	return nil
}

func (h *Handler) checkSubmissionWindow(ctx context.Context, tx pgx.Tx, teamID, editionID, campusID uuid.UUID, round string) error {
	if err := lockTeamSubmission(ctx, tx, campusID, teamID); err != nil {
		return err
	}
	var w submissionWindow
	err := tx.QueryRow(ctx, `
		SELECT c.current_phase,coalesce(m.track_status,''),
		CASE WHEN $4='ROUND_1_PPT' THEN e.r1_opens_at ELSE c.hackathon_starts_at END,
		CASE WHEN $4='ROUND_1_PPT' THEN e.r1_closes_at ELSE least(c.hackathon_ends_at,c.phase_ends_at,c.hackathon_starts_at+interval '510 minutes') END,
		e.allow_late_r1,s.late_allowed_until,exists(select from public.hackathon_roster($1) where checked_in)
		FROM hackathon_campuses c JOIN hackathon_editions e ON e.id=c.edition_id
		LEFT JOIN hackathon_team_meta m ON m.team_id=$1 AND m.campus_id=c.id
		LEFT JOIN hackathon_submissions s ON s.team_id=$1 AND s.round=$4
		WHERE c.id=$3 AND e.id=$2 AND e.status='ACTIVE'
	`, teamID, editionID, campusID, round).Scan(&w.phase, &w.status, &w.opens, &w.closes, &w.allowLate, &w.override, &w.checkedIn)
	if err != nil {
		return err
	}
	if round == "ROUND_1_PPT" && w.status != "" && w.status != "FORMING" && w.status != "REGISTERED" {
		return httputil.Conflict("SUBMISSION_LOCKED", "Round 1 is locked")
	}
	return w.validate(time.Now(), round)
}

func (h *Handler) submitSubmission(w http.ResponseWriter, r *http.Request) {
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
	if round != "ROUND_1_PPT" && round != "ROUND_2_FINAL" {
		httputil.HandleError(w, httputil.BadRequest("round must be ROUND_1_PPT or ROUND_2_FINAL"))
		return
	}

	ctx := r.Context()
	var input struct {
		Version int `json:"version"`
	}
	if err := httputil.DecodeJSON(r, &input); err != nil {
		httputil.HandleError(w, err)
		return
	}
	if input.Version < 1 {
		httputil.HandleError(w, httputil.BadRequest("Save a draft before submitting"))
		return
	}
	var subStatus string
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		editionID, campusID, lErr := h.ensureTeamLeader(ctx, tx, teamID, uid)
		if lErr != nil {
			return lErr
		}
		if wErr := h.checkSubmissionWindow(ctx, tx, teamID, editionID, campusID, round); wErr != nil {
			return wErr
		}
		var minSize, maxSize, count int
		var missingBrief bool
		if err := tx.QueryRow(ctx, `SELECT team_min,team_max,(SELECT count(*) FROM public.hackathon_roster($2)),
 EXISTS(SELECT FROM hackathon_problem_statements WHERE edition_id=$1 AND active)
 AND NOT EXISTS(SELECT FROM hackathon_team_meta m JOIN hackathon_problem_statements p ON p.id=m.problem_statement_id
 WHERE m.team_id=$2 AND p.edition_id=$1 AND p.active)
 FROM hackathon_editions WHERE id=$1`, editionID, teamID).Scan(&minSize, &maxSize, &count, &missingBrief); err != nil {
			return err
		}
		if missingBrief {
			return httputil.Conflict("PROBLEM_REQUIRED", "Choose a published problem in the Problems tab before submitting")
		}
		if count < minSize || count > maxSize {
			return httputil.Conflict("TEAM_INCOMPLETE", fmt.Sprintf("Your team needs %d–%d registered members", minSize, maxSize))
		}
		var deckURL, repoURL, problem, agentic string
		qErr := tx.QueryRow(ctx, `
			SELECT COALESCE(external_deck_url,''), COALESCE(repo_url,''), problem_summary, agentic_approach
			FROM hackathon_submissions WHERE team_id = $1 AND round = $2 FOR UPDATE
		`, teamID, round).Scan(&deckURL, &repoURL, &problem, &agentic)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.BadRequest("Save your draft first before submitting")
		}
		if qErr != nil {
			return qErr
		}
		if round == "ROUND_1_PPT" {
			if _, uErr := ValidateHTTPSURL(deckURL, true); uErr != nil {
				return httputil.BadRequest("A valid https:// presentation deck URL is required for Round 1")
			}
			if strings.TrimSpace(problem) == "" || strings.TrimSpace(agentic) == "" {
				return httputil.BadRequest("Complete problem summary and Agentic AI approach before submitting")
			}
		} else {
			if _, uErr := ValidateHTTPSURL(repoURL, true); uErr != nil {
				return httputil.BadRequest("A valid https:// GitHub/repo URL is required for Round 2")
			}
		}

		uErr := tx.QueryRow(ctx, `
			UPDATE hackathon_submissions s SET status=CASE WHEN now()>=deadline.cutoff THEN 'LATE' ELSE 'SUBMITTED' END,
            is_late=coalesce(now()>=deadline.cutoff,false),
            submitted_by=$3,submitted_at=now(),checklist_complete=true,updated_at=now(),version=s.version+1
            FROM (SELECT c.id,CASE WHEN $2='ROUND_1_PPT' THEN e.r1_closes_at
             ELSE least(c.phase_ends_at,c.hackathon_ends_at,c.hackathon_starts_at+interval '510 minutes') END AS cutoff
             FROM hackathon_campuses c JOIN hackathon_editions e ON e.id=c.edition_id) deadline
            WHERE deadline.id=s.campus_id AND s.team_id=$1 AND s.round=$2 AND s.status='DRAFT' AND s.version=$4 RETURNING s.status
		`, teamID, round, uid, input.Version).Scan(&subStatus)
		if errors.Is(uErr, pgx.ErrNoRows) {
			return httputil.Conflict("SUBMISSION_LOCKED", "The draft changed. Refresh and check the latest version before submitting.")
		}
		if uErr != nil {
			return uErr
		}
		nextTrack := "R1_SUBMITTED"
		if round == "ROUND_2_FINAL" {
			nextTrack = "FINAL_SUBMITTED"
		}
		_, tErr := tx.Exec(ctx, `
			INSERT INTO hackathon_team_meta (team_id, edition_id, campus_id, track_status, updated_at)
			VALUES ($1, $2, $3, $4, now())
			ON CONFLICT (team_id) DO UPDATE SET track_status = EXCLUDED.track_status,
 ps_locked=hackathon_team_meta.ps_locked OR hackathon_team_meta.problem_statement_id IS NOT NULL, updated_at = now()
		`, teamID, editionID, campusID, nextTrack)
		return tErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"status": subStatus})
}

func (h *Handler) createAppeal(w http.ResponseWriter, r *http.Request) {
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
		Round  string `json:"round"`
		Reason string `json:"reason"`
	}
	if err := httputil.DecodeJSON(r, &body); err != nil {
		httputil.HandleError(w, err)
		return
	}
	reason := strings.TrimSpace(body.Reason)
	if utf8.RuneCountInString(reason) < 10 || utf8.RuneCountInString(reason) > 1200 {
		httputil.HandleError(w, httputil.BadRequest("Appeal reason must be 10–1200 characters"))
		return
	}
	round := strings.ToUpper(strings.TrimSpace(body.Round))
	if round != "ROUND_1_PPT" && round != "ROUND_2_FINAL" {
		httputil.HandleError(w, httputil.BadRequest("round must be ROUND_1_PPT or ROUND_2_FINAL"))
		return
	}
	ctx := r.Context()
	var id uuid.UUID
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		editionID, campusID, lErr := h.ensureTeamLeader(ctx, tx, teamID, uid)
		if lErr != nil {
			return lErr
		}
		var allowed bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM hackathon_campuses c JOIN hackathon_editions e ON e.id=c.edition_id
 JOIN fest_results f ON f.event_id=c.event_id AND f.status='PUBLISHED'
 WHERE c.id=$1 AND e.id=$2 AND f.kind::text=CASE WHEN $3='ROUND_1_PPT' THEN 'SHORTLIST' ELSE 'FINAL' END
 AND now()>=f.published_at AND now()<f.published_at+make_interval(mins=>e.appeal_window_minutes))`, campusID, editionID, round).Scan(&allowed); err != nil {
			return err
		}
		if !allowed {
			return httputil.Conflict("APPEAL_CLOSED", "Appeals are closed for this round")
		}
		return tx.QueryRow(ctx, `
			INSERT INTO hackathon_appeals (team_id, campus_id, round, reason, submitted_by)
			VALUES ($1, $2, $3, $4, $5)
			RETURNING id
		`, teamID, campusID, round, reason, uid).Scan(&id)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "status": "OPEN"})
}
