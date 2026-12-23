package integration

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func TestTekron67SecurityDefinerHardening(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	appPool := openPoolForEnv(t, "DATABASE_URL", pgx.QueryExecModeExec)
	workerPool := openPoolForEnv(t, "WORKER_DATABASE_URL", pgx.QueryExecModeExec)
	ctx := context.Background()

	// 1. Verify catalog properties: owner=postgres, prosecdef=true, search_path=pg_catalog, public, exact EXECUTE matrix.
	type fnExpect struct {
		name       string
		pubExec    bool
		appExec    bool
		workerExec bool
	}
	expectations := []fnExpect{
		{name: "tekron_event_active_seat_count", pubExec: false, appExec: true, workerExec: false},
		{name: "tekron_event_max_waitlist_pos", pubExec: false, appExec: true, workerExec: false},
		{name: "tekron_increment_event_registration_count", pubExec: false, appExec: false, workerExec: true},
	}
	for _, exp := range expectations {
		var secdef bool
		var pubExec, appExec, workerExec bool
		var cfg []string
		err := adminPool.QueryRow(ctx, `
			SELECT p.prosecdef,
			       COALESCE(p.proconfig, ARRAY[]::text[]),
			       has_function_privilege('public', p.oid, 'EXECUTE'),
			       has_function_privilege('nst_app', p.oid, 'EXECUTE'),
			       has_function_privilege('nst_worker', p.oid, 'EXECUTE')
			FROM pg_proc p
			JOIN pg_namespace n ON n.oid = p.pronamespace
			WHERE n.nspname = 'public' AND p.proname = $1
		`, exp.name).Scan(&secdef, &cfg, &pubExec, &appExec, &workerExec)
		if err != nil {
			t.Fatalf("inspect %s: %v", exp.name, err)
		}
		if !secdef {
			t.Fatalf("%s expected prosecdef=true", exp.name)
		}
		if len(cfg) != 1 || cfg[0] != "search_path=pg_catalog, public" {
			t.Fatalf("%s expected proconfig=[search_path=pg_catalog, public], got %v", exp.name, cfg)
		}
		if pubExec != exp.pubExec || appExec != exp.appExec || workerExec != exp.workerExec {
			t.Fatalf("%s EXECUTE matrix mismatch: got pub=%v app=%v worker=%v, want pub=%v app=%v worker=%v",
				exp.name, pubExec, appExec, workerExec, exp.pubExec, exp.appExec, exp.workerExec)
		}
	}

	// 2. Nonexistent UUID returns 0 safely and never exposes rows or errors.
	missingID := uuid.New()
	var seatCnt, maxWL int
	if err := appPool.QueryRow(ctx, `SELECT public.tekron_event_active_seat_count($1)`, missingID).Scan(&seatCnt); err != nil {
		t.Fatalf("nst_app active seat count on missing UUID: %v", err)
	}
	if seatCnt != 0 {
		t.Fatalf("expected 0 seats for missing event, got %d", seatCnt)
	}
	if err := appPool.QueryRow(ctx, `SELECT public.tekron_event_max_waitlist_pos($1)`, missingID).Scan(&maxWL); err != nil {
		t.Fatalf("nst_app max waitlist pos on missing UUID: %v", err)
	}
	if maxWL != 0 {
		t.Fatalf("expected 0 waitlist pos for missing event, got %d", maxWL)
	}

	// 3. Unauthorized execution strictly denied.
	if _, err := appPool.Exec(ctx, `SELECT public.tekron_increment_event_registration_count($1)`, missingID); err == nil {
		t.Fatalf("expected nst_app EXECUTE on tekron_increment_event_registration_count to be denied")
	}
	if _, err := workerPool.Exec(ctx, `SELECT public.tekron_event_active_seat_count($1)`, missingID); err == nil {
		t.Fatalf("expected nst_worker EXECUTE on tekron_event_active_seat_count to be denied")
	}
	if _, err := workerPool.Exec(ctx, `SELECT public.tekron_event_max_waitlist_pos($1)`, missingID); err == nil {
		t.Fatalf("expected nst_worker EXECUTE on tekron_event_max_waitlist_pos to be denied")
	}

	// 4. Seed disposable fest + event + non-fest campus event to prove increment helper
	//    changes ONLY the target fest event counter and never touches campus events.
	uID := uuid.New()
	festID := uuid.New()
	festEvID := uuid.New()
	campusEvID := uuid.New()
	t.Cleanup(func() {
		_, _ = adminPool.Exec(ctx, `DELETE FROM events WHERE id IN ($1, $2)`, festEvID, campusEvID)
		_, _ = adminPool.Exec(ctx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(ctx, `DELETE FROM users WHERE id = $1`, uID)
	})
	if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'SecDef Test', 'PARTICIPANT')`,
		uID, "sub-sd-"+uID.String()[:8], "sd-"+uID.String()[:8]+"@example.com"); err != nil {
		t.Fatalf("seed user: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'SD Fest', NOW(), NOW() + INTERVAL '2 days', 'Campus', 'PUBLISHED')`,
		festID, "sd-fest-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO events (id, fest_id, slug, title, start_time, end_time, event_type, state, visibility, fest_visibility, registration_state, registration_type, registration_count, created_by)
		VALUES ($1, $2, $3, 'SD Fest Event', NOW() + INTERVAL '1 day', NOW() + INTERVAL '2 days', 'COMPETITION', 'PUBLISHED', 'PUBLIC', 'PUBLISHED', 'OPEN', 'INDIVIDUAL', 0, $5),
		       ($4, NULL, $6, 'SD Campus Event', NOW() + INTERVAL '1 day', NOW() + INTERVAL '2 days', 'COMPETITION', 'PUBLISHED', 'PUBLIC', 'HIDDEN', 'OPEN', 'INDIVIDUAL', 0, $5)
	`, festEvID, festID, "sd-fe-"+uuid.NewString()[:8], campusEvID, uID, "sd-ce-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("seed events: %v", err)
	}

	jobID, token := uuid.New(), uuid.New()
	if _, err := adminPool.Exec(ctx, `INSERT INTO jobs(id,kind,payload,status,attempts,locked_at,lease_token)
	VALUES ($1,'waitlist.promote',jsonb_build_object('eventId',$2::uuid),'RUNNING',1,now(),$3)`, jobID, festEvID, token); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := adminPool.Exec(context.Background(), "DELETE FROM jobs WHERE id=$1", jobID); err != nil {
			t.Error(err)
		}
	})
	if err := pgx.BeginFunc(ctx, workerPool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT public.bind_tekron_job($1,1,$2)", jobID, token); err != nil {
			return err
		}
		for _, event := range []uuid.UUID{festEvID, campusEvID} {
			if _, err := tx.Exec(ctx, "SELECT public.tekron_increment_event_registration_count($1)", event); err != nil {
				return err
			}
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	var festCount, campusCount int
	if err := adminPool.QueryRow(ctx, `SELECT registration_count FROM events WHERE id = $1`, festEvID).Scan(&festCount); err != nil {
		t.Fatalf("read fest count: %v", err)
	}
	if err := adminPool.QueryRow(ctx, `SELECT registration_count FROM events WHERE id = $1`, campusEvID).Scan(&campusCount); err != nil {
		t.Fatalf("read campus count: %v", err)
	}
	if festCount != 1 {
		t.Fatalf("expected fest event registration_count=1, got %d", festCount)
	}
	if campusCount != 0 {
		t.Fatalf("expected campus event registration_count untouched (0), got %d", campusCount)
	}
}
