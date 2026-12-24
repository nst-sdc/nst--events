package integration

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/tekronreg"
)

func TestTekron68TeamCreateJoinAndCapacityUnderRLS(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	workerPool := openPoolForEnv(t, "WORKER_DATABASE_URL", pgx.QueryExecModeExec)
	ctx := context.Background()

	// 1. Verify exact EXECUTE matrix on the 3 new team SECURITY DEFINER helpers.
	for _, fn := range []string{
		"tekron_event_active_team_count",
		"tekron_team_active_member_count",
		"tekron_team_has_confirmed_reg",
	} {
		var pubExec, appExec, workerExec bool
		var cfg []string
		if err := adminPool.QueryRow(ctx, `
			SELECT COALESCE(p.proconfig, ARRAY[]::text[]),
			       has_function_privilege('public', p.oid, 'EXECUTE'),
			       has_function_privilege('nst_app', p.oid, 'EXECUTE'),
			       has_function_privilege('nst_worker', p.oid, 'EXECUTE')
			FROM pg_proc p
			JOIN pg_namespace n ON n.oid = p.pronamespace
			WHERE n.nspname = 'public' AND p.proname = $1
		`, fn).Scan(&cfg, &pubExec, &appExec, &workerExec); err != nil {
			t.Fatalf("inspect %s: %v", fn, err)
		}
		if len(cfg) != 1 || cfg[0] != "search_path=pg_catalog, public" {
			t.Fatalf("%s expected search_path=pg_catalog, public, got %v", fn, cfg)
		}
		if pubExec || !appExec || workerExec {
			t.Fatalf("%s bad EXECUTE matrix: pub=%v app=%v worker=%v", fn, pubExec, appExec, workerExec)
		}
		if _, err := workerPool.Exec(ctx, `SELECT public.`+fn+`($1)`, uuid.New()); err == nil {
			t.Fatalf("expected nst_worker EXECUTE on %s to be denied", fn)
		}
	}

	// 2. Real team create + join + TEAM_FULL + CAPACITY_FULL via tekronreg.Handler on nst_app.
	appDBCfg := database.DefaultConfig(os.Getenv("DATABASE_URL"), "")
	appPool, err := database.NewAppPool(ctx, appDBCfg)
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	u1, u2, u3 := uuid.New(), uuid.New(), uuid.New()
	orgID, festID, evID := uuid.New(), uuid.New(), uuid.New()

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id = $1`, evID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM teams WHERE event_id = $1`, evID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM participant_profiles WHERE user_id IN ($1,$2,$3)`, u1, u2, u3)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, evID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM organisations WHERE id = $1`, orgID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1,$2,$3)`, u1, u2, u3)
	})

	for i, u := range []uuid.UUID{u1, u2, u3} {
		sub := "sub-t68-" + u.String()[:8]
		email := "t68-" + u.String()[:8] + "@example.com"
		if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1,$2,$3,$4,'PARTICIPANT')`,
			u, sub, email, "Team User "+string(rune('A'+i))); err != nil {
			t.Fatalf("seed user %d: %v", i, err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO organisations (id, name, normalized_name) VALUES ($1, 'T68 College', $2)`,
		orgID, "t68 college "+uuid.NewString()[:8]); err != nil {
		t.Fatalf("seed org: %v", err)
	}
	for _, u := range []uuid.UUID{u1, u2, u3} {
		if _, err := adminPool.Exec(ctx, `
			INSERT INTO participant_profiles (user_id, organisation_id, organisation_raw, phone, terms_version, terms_accepted_at)
			VALUES ($1, $2, 'T68 College', '+919876543210', 1, NOW())
		`, u, orgID); err != nil {
			t.Fatalf("seed profile: %v", err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'T68 Fest', NOW(), NOW() + INTERVAL '2 days', 'Campus', 'PUBLISHED')`,
		festID, "t68-fest-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	// Team event: max_capacity = 1 team, team_min = 1, team_max = 2, waitlist disabled.
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO events (id, fest_id, slug, title, start_time, end_time, event_type, state, visibility, fest_visibility, is_paid, price_paise, max_capacity, team_min, team_max, waitlist_enabled, registration_state, registration_type, created_by)
		VALUES ($1, $2, $3, 'T68 Team Event', NOW() + INTERVAL '1 day', NOW() + INTERVAL '2 days', 'COMPETITION', 'PUBLISHED', 'PUBLIC', 'PUBLISHED', false, 0, 1, 1, 2, false, 'OPEN', 'TEAM', $4)
	`, evID, festID, "t68-ev-"+uuid.NewString()[:8], u1); err != nil {
		t.Fatalf("seed team event: %v", err)
	}

	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	h := tekronreg.NewHandler(appPool, config.Config{PaymentsMode: "test"})
	r.Route("/v1", func(sub chi.Router) { h.MountRoutes(sub, passAuth, passAuth) })

	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// u1 creates team (1/1 teams used).
	cRec := do(u1, http.MethodPost, "/v1/tekron/events/"+evID.String()+"/teams", `{"teamName":"Alpha"}`)
	if cRec.Code != http.StatusCreated && cRec.Code != http.StatusOK {
		t.Fatalf("u1 createTeam failed: %d %s", cRec.Code, cRec.Body.String())
	}
	var cBody struct {
		JoinCode string `json:"joinCode"`
	}
	if err := json.Unmarshal(cRec.Body.Bytes(), &cBody); err != nil || cBody.JoinCode == "" {
		t.Fatalf("decode joinCode: %v %s", err, cRec.Body.String())
	}

	// u2 tries to create a 2nd team -> MUST be rejected (max_capacity = 1 team).
	c2Rec := do(u2, http.MethodPost, "/v1/tekron/events/"+evID.String()+"/teams", `{"teamName":"Beta"}`)
	if c2Rec.Code != http.StatusConflict {
		t.Fatalf("expected u2 createTeam 409 CAPACITY_FULL, got %d %s", c2Rec.Code, c2Rec.Body.String())
	}

	// u2 joins u1's team by code -> MUST succeed (2/2 members; tests leaderConfirmed + teams SELECT without FOR UPDATE).
	j2Rec := do(u2, http.MethodPost, "/v1/tekron/events/"+evID.String()+"/teams/join-by-code", `{"joinCode":"`+cBody.JoinCode+`"}`)
	if j2Rec.Code != http.StatusCreated && j2Rec.Code != http.StatusOK {
		t.Fatalf("u2 joinTeamByCode failed: %d %s", j2Rec.Code, j2Rec.Body.String())
	}

	// u3 tries to join full team (2/2) -> MUST be rejected with 409 TEAM_FULL.
	j3Rec := do(u3, http.MethodPost, "/v1/tekron/events/"+evID.String()+"/teams/join-by-code", `{"joinCode":"`+cBody.JoinCode+`"}`)
	if j3Rec.Code != http.StatusConflict {
		t.Fatalf("expected u3 joinTeamByCode 409 TEAM_FULL, got %d %s", j3Rec.Code, j3Rec.Body.String())
	}
}
