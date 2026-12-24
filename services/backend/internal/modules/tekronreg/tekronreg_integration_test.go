package tekronreg

import (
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
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestTekronRegistrationTypesIntegration(t *testing.T) {
	// Fixture setup uses the direct pool. Requests always use the runtime role.
	dbURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	if dbURL == "" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping DB-backed registration integration test")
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
		t.Fatalf("new app pool: %v", err)
	}
	defer appPool.Close()

	h := NewHandler(appPool, config.Config{PaymentsMode: "test"})
	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	h.MountRoutes(r, passAuth, passAuth)

	suffix := uuid.NewString()[:8]
	festID := uuid.New()
	u1 := uuid.New()
	u2 := uuid.New()
	u3 := uuid.New()
	evIndiv := uuid.New()
	evTeamFree := uuid.New()
	evTeamPaid := uuid.New()

	defer func() {
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM event_registrations WHERE event_id IN ($1, $2, $3)`, evIndiv, evTeamFree, evTeamPaid)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM teams WHERE event_id IN ($1, $2, $3)`, evIndiv, evTeamFree, evTeamPaid)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM events WHERE id IN ($1, $2, $3)`, evIndiv, evTeamFree, evTeamPaid)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM participant_profiles WHERE user_id = ANY($1)`, []uuid.UUID{u1, u2, u3})
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM users WHERE id = ANY($1)`, []uuid.UUID{u1, u2, u3})
	}()

	for _, uid := range []uuid.UUID{u1, u2, u3} {
		if _, err := rawPool.Exec(ctx, `
			INSERT INTO users (id, google_sub, email, full_name, global_role)
			VALUES ($1, $2, $3, 'Reg User', 'PARTICIPANT')
		`, uid, "sub-"+uid.String(), uid.String()+"@ext.local"); err != nil {
			t.Fatalf("seed user: %v", err)
		}
		if _, err := rawPool.Exec(ctx, `
			INSERT INTO participant_profiles (user_id, organisation_raw, phone, terms_version, terms_accepted_at, is_internal)
			VALUES ($1, 'Test College', '+919876543210', 1, NOW(), false)
		`, uid); err != nil {
			t.Fatalf("seed profile: %v", err)
		}
	}

	if _, err := rawPool.Exec(ctx, `
		INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status)
		VALUES ($1, $2, 'Tekron Reg Test', NOW(), NOW() + INTERVAL '2 days', 'Campus', 'PUBLISHED')
	`, festID, "tekron-reg-"+suffix); err != nil {
		t.Fatalf("seed fest: %v", err)
	}

	if _, err := rawPool.Exec(ctx, `
		INSERT INTO events (id, title, start_time, end_time, state, visibility, event_type, created_by, fest_id, fest_visibility, registration_type, is_paid, price_paise, max_capacity, max_participants, waitlist_enabled, team_min, team_max) VALUES
		($1, 'Indiv Event', NOW() + INTERVAL '2 hours', NOW() + INTERVAL '3 hours', 'PUBLISHED','PUBLIC','COMPETITION', $4, $5, 'PUBLISHED', 'INDIVIDUAL', false, 0, 1, 1, false, NULL, NULL),
		($2, 'Free Team Event', NOW() + INTERVAL '4 hours', NOW() + INTERVAL '5 hours', 'PUBLISHED','PUBLIC','COMPETITION', $4, $5, 'PUBLISHED', 'TEAM', false, 0, 5, 10, false, 2, 2),
		($3, 'Paid Team Event', NOW() + INTERVAL '6 hours', NOW() + INTERVAL '7 hours', 'PUBLISHED','PUBLIC','COMPETITION', $4, $5, 'PUBLISHED', 'TEAM', true, 19900, 5, 10, false, 2, 4)
	`, evIndiv, evTeamFree, evTeamPaid, u1, festID); err != nil {
		t.Fatalf("seed events: %v", err)
	}

	doReq := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, strings.NewReader(body))
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. INDIVIDUAL registration succeeds & rejects team creation
	rec := doReq(u1, http.MethodPost, "/tekron/events/"+evIndiv.String()+"/register", "")
	if rec.Code != http.StatusCreated {
		t.Fatalf("INDIVIDUAL register = %d: %s", rec.Code, rec.Body.String())
	}
	var indivResp struct {
		RegistrationID string `json:"registrationId"`
		Status         string `json:"status"`
		Duplicate      bool   `json:"duplicate"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &indivResp)
	if indivResp.Status != "REGISTERED" {
		t.Fatalf("INDIVIDUAL status = %q, want REGISTERED", indivResp.Status)
	}
	if teamOnIndiv := doReq(u2, http.MethodPost, "/tekron/events/"+evIndiv.String()+"/teams", `{"teamName":"BadTeam"}`); teamOnIndiv.Code != http.StatusConflict {
		t.Fatalf("team create on INDIVIDUAL event = %d, want 409", teamOnIndiv.Code)
	}
	// Capacity limit (max_capacity=1) blocks u2
	if fullRec := doReq(u2, http.MethodPost, "/tekron/events/"+evIndiv.String()+"/register", ""); fullRec.Code != http.StatusConflict {
		t.Fatalf("INDIVIDUAL full event = %d, want 409", fullRec.Code)
	}
	// Duplicate prevention returns duplicate=true for u1
	dupRec := doReq(u1, http.MethodPost, "/tekron/events/"+evIndiv.String()+"/register", "")
	_ = json.Unmarshal(dupRec.Body.Bytes(), &indivResp)
	if !indivResp.Duplicate {
		t.Fatal("expected duplicate=true on repeat INDIVIDUAL registration")
	}

	// 2. TEAM registration rejects solo register
	if soloOnTeam := doReq(u1, http.MethodPost, "/tekron/events/"+evTeamFree.String()+"/register", ""); soloOnTeam.Code != http.StatusConflict {
		t.Fatalf("solo register on TEAM event = %d, want 409", soloOnTeam.Code)
	}

	// 3. Free TEAM creation + join by code + team_max=2 enforcement
	teamRec := doReq(u1, http.MethodPost, "/tekron/events/"+evTeamFree.String()+"/teams", `{"teamName":"Alpha"}`)
	if teamRec.Code != http.StatusCreated {
		t.Fatalf("TEAM create = %d: %s", teamRec.Code, teamRec.Body.String())
	}
	var teamResp struct {
		JoinCode       string `json:"joinCode"`
		RegistrationID string `json:"registrationId"`
	}
	_ = json.Unmarshal(teamRec.Body.Bytes(), &teamResp)
	if len(teamResp.JoinCode) != 6 {
		t.Fatalf("joinCode len = %d, want 6", len(teamResp.JoinCode))
	}
	joinRec := doReq(u2, http.MethodPost, "/tekron/events/"+evTeamFree.String()+"/teams/join-by-code", `{"joinCode":"`+teamResp.JoinCode+`"}`)
	if joinRec.Code != http.StatusCreated {
		t.Fatalf("u2 join team = %d: %s", joinRec.Code, joinRec.Body.String())
	}
	// team_max=2 rejects u3
	if overRec := doReq(u3, http.MethodPost, "/tekron/events/"+evTeamFree.String()+"/teams/join-by-code", `{"joinCode":"`+teamResp.JoinCode+`"}`); overRec.Code != http.StatusConflict {
		t.Fatalf("u3 over team_max = %d, want 409", overRec.Code)
	}

	// 4. Paid TEAM locks join_code until leader payment confirmed
	paidRec := doReq(u1, http.MethodPost, "/tekron/events/"+evTeamPaid.String()+"/teams", `{"teamName":"PaidSquad"}`)
	if paidRec.Code != http.StatusCreated {
		t.Fatalf("paid TEAM create = %d: %s", paidRec.Code, paidRec.Body.String())
	}
	var paidResp struct {
		JoinCode       string `json:"joinCode"`
		RegistrationID string `json:"registrationId"`
		Status         string `json:"status"`
	}
	_ = json.Unmarshal(paidRec.Body.Bytes(), &paidResp)
	if paidResp.Status != "PENDING_PAYMENT" {
		t.Fatalf("paid team leader status = %q, want PENDING_PAYMENT", paidResp.Status)
	}
	lockedJoin := doReq(u2, http.MethodPost, "/tekron/events/"+evTeamPaid.String()+"/teams/join-by-code", `{"joinCode":"`+paidResp.JoinCode+`"}`)
	if lockedJoin.Code != http.StatusConflict {
		t.Fatalf("join before leader payment = %d, want 409", lockedJoin.Code)
	}
	// Simulate payment confirmation
	if _, err := rawPool.Exec(ctx, `UPDATE event_registrations SET registration_status = 'REGISTERED', hold_expires_at = NULL WHERE id = $1`, paidResp.RegistrationID); err != nil {
		t.Fatalf("confirm leader reg: %v", err)
	}
	unlockedJoin := doReq(u2, http.MethodPost, "/tekron/events/"+evTeamPaid.String()+"/teams/join-by-code", `{"joinCode":"`+paidResp.JoinCode+`"}`)
	if unlockedJoin.Code != http.StatusCreated {
		t.Fatalf("join after leader payment = %d: %s", unlockedJoin.Code, unlockedJoin.Body.String())
	}

	// 5. Cancellation preserves integrity & registration history reads cleanly
	cancelRec := doReq(u1, http.MethodDelete, "/tekron/registrations/"+indivResp.RegistrationID, "")
	if cancelRec.Code != http.StatusOK {
		t.Fatalf("cancel INDIVIDUAL reg = %d: %s", cancelRec.Code, cancelRec.Body.String())
	}
	histRec := doReq(u1, http.MethodGet, "/tekron/me/registrations", "")
	if histRec.Code != http.StatusOK {
		t.Fatalf("GET /tekron/me/registrations = %d", histRec.Code)
	}
}
