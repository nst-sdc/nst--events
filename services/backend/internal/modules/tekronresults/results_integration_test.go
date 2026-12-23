package tekronresults

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/checkin"
)

func TestResultsCertificatesPointsHandoverAndFeedbackE2E(t *testing.T) {
	// Fixture setup uses the direct pool. Requests always use the runtime role.
	dbURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	if dbURL == "" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping Milestone 5 DB integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	rawPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(dbURL))
	if err != nil {
		t.Fatalf("connect db: %v", err)
	}
	defer rawPool.Close()
	if err := rawPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping integration test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	srcID := uuid.New()
	winnerID := uuid.New()
	noCheckInID := uuid.New()
	festID := uuid.New()
	eventID := uuid.New()
	winRegID := uuid.New()
	noRegID := uuid.New()
	festSlug := "res-fest-" + uuid.NewString()[:8]
	eventSlug := "res-ev-" + uuid.NewString()[:8]

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = rawPool.Exec(cCtx, `DELETE FROM event_feedback WHERE event_id = $1`, eventID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM certificates WHERE event_id = $1`, eventID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM points_ledger WHERE event_id = $1`, eventID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM audit_logs WHERE actor_id = $1`, srcID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM fest_result_entries WHERE result_id IN (SELECT id FROM fest_results WHERE event_id = $1)`, eventID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM fest_results WHERE event_id = $1`, eventID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM check_ins WHERE event_id = $1`, eventID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id = $1`, eventID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, eventID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2, $3)`, srcID, winnerID, noCheckInID)
	})

	for _, u := range []struct {
		id   uuid.UUID
		name string
	}{
		{srcID, "SRC Admin"},
		{winnerID, "Winner Alice"},
		{noCheckInID, "NoCheckIn Bob"},
	} {
		if _, err := rawPool.Exec(ctx, `
			INSERT INTO users (id, google_sub, email, full_name, global_role)
			VALUES ($1, $2, $3, $4, 'PARTICIPANT')
		`, u.id, "sub-"+u.id.String()[:8], u.id.String()[:8]+"@example.com", u.name); err != nil {
			t.Fatalf("insert user: %v", err)
		}
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status)
		VALUES ($1, $2, 'Results Fest', NOW(), NOW() + INTERVAL '2 days', 'Campus', 'PUBLISHED')
	`, festID, festSlug); err != nil {
		t.Fatalf("insert fest: %v", err)
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO fest_members (id, fest_id, email, user_id, fest_role, department_id, active)
		VALUES (gen_random_uuid(), $1, $2, $3, 'SRC', NULL, true)
	`, festID, srcID.String()[:8]+"@example.com", srcID); err != nil {
		t.Fatalf("insert SRC member: %v", err)
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, is_paid, price_paise, registration_type, created_by)
		VALUES ($1, $2, $3, 'Code Finals', NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour', 'PUBLISHED','PUBLIC','COMPETITION', 'PUBLISHED', false, 0, 'INDIVIDUAL', $4)
	`, eventID, festID, eventSlug, srcID); err != nil {
		t.Fatalf("insert event: %v", err)
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, ticket_code, ticket_secret)
		VALUES ($1, $3, $4, 'REGISTERED', 'ATTENDEE', $5, 'sec1'),
		       ($2, $3, $6, 'REGISTERED', 'ATTENDEE', $7, 'sec2')
	`, winRegID, noRegID, eventID, winnerID, "A"+uuid.NewString()[:7], noCheckInID, "B"+uuid.NewString()[:7]); err != nil {
		t.Fatalf("insert regs: %v", err)
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO check_ins (id, event_id, registration_id, user_id, method, by_user_id)
		VALUES (gen_random_uuid(), $1, $2, $3, 'MANUAL', $4)
	`, eventID, winRegID, winnerID, srcID); err != nil {
		t.Fatalf("insert check_in: %v", err)
	}

	h := NewHandler(appPool)
	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	r.Route("/v1", func(sub chi.Router) {
		h.MountRoutes(sub, passAuth)
		checkin.NewHandler(appPool).MountRoutes(sub, passAuth)
	})

	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, bytes.NewBufferString(body))
		if actor != uuid.Nil {
			req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. Unauthorized participant cannot save results.
	if rec := do(winnerID, http.MethodPut, "/v1/staff/events/"+eventID.String()+"/results/FINAL", `{"entries":[]}`); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for participant saving results, got %d", rec.Code)
	}

	// 2. Unchecked-in participant rejected.
	if rec := do(srcID, http.MethodPut, "/v1/staff/events/"+eventID.String()+"/results/FINAL", `{"entries":[{"placement":1,"label":"1st Place","userId":"`+noCheckInID.String()+`","points":100}]}`); rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 for unchecked-in winner, got %d (%s)", rec.Code, rec.Body.String())
	}

	// 3. Save & publish FINAL results for checked-in winner.
	if rec := do(srcID, http.MethodPut, "/v1/staff/events/"+eventID.String()+"/results/FINAL", `{"entries":[{"placement":1,"label":"1st Place","userId":"`+winnerID.String()+`","points":150,"prizeNote":"Trophy"}]}`); rec.Code != http.StatusOK {
		t.Fatalf("save final draft failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(srcID, http.MethodPost, "/v1/staff/events/"+eventID.String()+"/results/FINAL/publish", ``); rec.Code != http.StatusOK {
		t.Fatalf("publish final failed: %d %s", rec.Code, rec.Body.String())
	}

	if rec := do(srcID, http.MethodPut, "/v1/staff/events/"+eventID.String()+"/results/FINAL", `{"entries":[]}`); rec.Code != 409 {
		t.Fatalf("published edit returned %d", rec.Code)
	}
	// Verify WINNER certificate and RESULT points were created automatically.
	var scanID uuid.UUID
	if err := rawPool.QueryRow(ctx, "SELECT id FROM check_ins WHERE registration_id=$1", winRegID).Scan(&scanID); err != nil {
		t.Fatal(err)
	}
	if rec := do(srcID, http.MethodDelete, "/v1/check-ins/"+scanID.String()+"?reason=review", ""); rec.Code != http.StatusConflict {
		t.Fatalf("published attendance undo: %d", rec.Code)
	}
	var certCount int
	var placement string
	if err := rawPool.QueryRow(ctx, `SELECT COUNT(*)::int, COALESCE(MAX(placement_label), '') FROM certificates WHERE event_id = $1 AND user_id = $2 AND kind = 'WINNER' AND revoked_at IS NULL`, eventID, winnerID).Scan(&certCount, &placement); err != nil {
		t.Fatalf("query winner cert: %v", err)
	}
	if certCount != 1 || placement != "1st Place" {
		t.Fatalf("expected 1 WINNER cert '1st Place', got count=%d placement=%q", certCount, placement)
	}
	var pts int
	if err := rawPool.QueryRow(ctx, `SELECT COALESCE(SUM(points), 0)::int FROM points_ledger WHERE event_id = $1 AND user_id = $2 AND source = 'RESULT'`, eventID, winnerID).Scan(&pts); err != nil {
		t.Fatalf("query points: %v", err)
	}
	if pts != 150 {
		t.Fatalf("expected 150 RESULT points, got %d", pts)
	}

	// 4. Fetch staff results & mark prize handover.
	getRec := do(srcID, http.MethodGet, "/v1/staff/events/"+eventID.String()+"/results", ``)
	if getRec.Code != http.StatusOK {
		t.Fatalf("get staff results failed: %d %s", getRec.Code, getRec.Body.String())
	}
	var parsed struct {
		Results []struct {
			Entries []struct {
				ID string `json:"id"`
			} `json:"entries"`
		} `json:"results"`
	}
	_ = json.Unmarshal(getRec.Body.Bytes(), &parsed)
	if len(parsed.Results) == 0 || len(parsed.Results[0].Entries) == 0 {
		t.Fatalf("expected result entry in staff results response")
	}
	entryID := parsed.Results[0].Entries[0].ID
	if rec := do(srcID, http.MethodPatch, "/v1/staff/events/"+eventID.String()+"/results/entries/"+entryID+"/handover", `{"prizeHandedOver":true,"note":"Signed receipt"}`); rec.Code != http.StatusOK {
		t.Fatalf("prize handover failed: %d %s", rec.Code, rec.Body.String())
	}

	// 5. Public results and leaderboards.
	pubRec := do(uuid.Nil, http.MethodGet, "/v1/fests/"+festSlug+"/events/"+eventSlug+"/results", ``)
	if pubRec.Code != http.StatusOK || !strings.Contains(pubRec.Body.String(), "Winner Alice") {
		t.Fatalf("public results failed: %d %s", pubRec.Code, pubRec.Body.String())
	}
	lbRec := do(uuid.Nil, http.MethodGet, "/v1/fests/"+festSlug+"/leaderboard/people", ``)
	if lbRec.Code != http.StatusOK || !strings.Contains(lbRec.Body.String(), "150") {
		t.Fatalf("people leaderboard failed: %d %s", lbRec.Code, lbRec.Body.String())
	}

	// 6. Feedback: unchecked-in rejected (403), checked-in accepted (201), duplicate rejected (409).
	if rec := do(noCheckInID, http.MethodPost, "/v1/me/feedback/"+eventID.String(), `{"rating":5,"comment":"Great"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unchecked-in feedback, got %d", rec.Code)
	}
	if rec := do(winnerID, http.MethodPost, "/v1/me/feedback/"+eventID.String(), `{"rating":5,"comment":"Loved it"}`); rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 for checked-in feedback, got %d (%s)", rec.Code, rec.Body.String())
	}
	if rec := do(winnerID, http.MethodPost, "/v1/me/feedback/"+eventID.String(), `{"rating":4}`); rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 for duplicate feedback, got %d", rec.Code)
	}

	// 7. Withdraw FINAL results -> points reversed and WINNER certificate revoked!
	if rec := do(srcID, http.MethodPost, "/v1/staff/events/"+eventID.String()+"/results/FINAL/withdraw", `{"reason":"Scoring review"}`); rec.Code != http.StatusOK {
		t.Fatalf("withdraw failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(uuid.Nil, http.MethodGet, "/v1/fests/"+festSlug+"/events/"+eventSlug+"/results", ""); rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), "Winner Alice") {
		t.Fatal("withdrawal did not remove published entry")
	}
	if err := rawPool.QueryRow(ctx, `SELECT COALESCE(SUM(points), 0)::int FROM points_ledger WHERE event_id = $1 AND user_id = $2 AND source = 'RESULT'`, eventID, winnerID).Scan(&pts); err != nil {
		t.Fatal(err)
	}
	if pts != 0 {
		t.Fatalf("expected 0 RESULT points after withdraw, got %d", pts)
	}
	var revokedReason *string
	if err := rawPool.QueryRow(ctx, `SELECT revoke_reason FROM certificates WHERE event_id = $1 AND user_id = $2 AND kind = 'WINNER'`, eventID, winnerID).Scan(&revokedReason); err != nil || revokedReason == nil || *revokedReason != "Scoring review" {
		t.Fatalf("expected revoked WINNER cert with reason 'Scoring review', got %v (%v)", revokedReason, err)
	}
}
