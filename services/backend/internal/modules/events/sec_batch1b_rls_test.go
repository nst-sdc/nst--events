package events

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
)

func openSecBatch1BPools(t *testing.T) (context.Context, *pgxpool.Pool, *database.AppPool) {
	t.Helper()
	directURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	appURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if directURL == "" || appURL == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping security batch 1B integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(directURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	t.Cleanup(adminPool.Close)
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping security batch 1B integration test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(appURL, ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	t.Cleanup(appPool.Close)
	return ctx, adminPool, appPool
}

func assertRLSViolation(t *testing.T, label string, err error) {
	t.Helper()
	if err == nil {
		t.Fatalf("%s: expected RLS violation (SQLSTATE 42501), got nil", label)
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "42501" {
		t.Fatalf("%s: expected SQLSTATE 42501, got %v", label, err)
	}
}

func TestSecurityBatch1BEventClubsUpdateRLS(t *testing.T) {
	ctx, adminPool, appPool := openSecBatch1BPools(t)

	clubA, clubB, clubC, clubD := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	evA, evB := uuid.New(), uuid.New()
	adminA, coreA, adminB, adminC, platformAdmin := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	allUsers := []uuid.UUID{adminA, coreA, adminB, adminC, platformAdmin}

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_clubs WHERE event_id IN ($1, $2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM club_memberships WHERE club_id IN ($1, $2, $3, $4)`, clubA, clubB, clubC, clubD)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1, $2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM clubs WHERE id IN ($1, $2, $3, $4)`, clubA, clubB, clubC, clubD)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}
	for _, u := range []struct {
		id   uuid.UUID
		role string
	}{
		{adminA, "STUDENT"},
		{coreA, "STUDENT"},
		{adminB, "STUDENT"},
		{adminC, "STUDENT"},
		{platformAdmin, "PLATFORM_ADMIN"},
	} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'B1B User', $4::"GlobalRole")`,
			u.id, "b1b-ec-"+u.id.String()[:8], "b1b-ec-"+u.id.String()[:8]+"@example.com", u.role)
	}
	mustExec(`INSERT INTO clubs (id, name) VALUES ($1, $5), ($2, $6), ($3, $7), ($4, $8)`,
		clubA, clubB, clubC, clubD,
		"B1B-A-"+uuid.NewString()[:6],
		"B1B-B-"+uuid.NewString()[:6],
		"B1B-C-"+uuid.NewString()[:6],
		"B1B-D-"+uuid.NewString()[:6])
	mustExec(`INSERT INTO club_memberships (id, user_id, club_id, role) VALUES
		(gen_random_uuid(), $1, $5, 'CLUB_ADMIN'),
		(gen_random_uuid(), $2, $5, 'CORE_MEMBER'),
		(gen_random_uuid(), $3, $6, 'CLUB_ADMIN'),
		(gen_random_uuid(), $4, $7, 'CLUB_ADMIN')`,
		adminA, coreA, adminB, adminC, clubA, clubB, clubC)
	mustExec(`INSERT INTO events (id, title, start_time, end_time, state, visibility, event_type, created_by) VALUES
		($1, 'B1B EC Event A', NOW()+INTERVAL '1 day', NOW()+INTERVAL '2 days', 'PUBLISHED', 'PUBLIC', 'COMPETITION', $3),
		($2, 'B1B EC Event B', NOW()+INTERVAL '1 day', NOW()+INTERVAL '2 days', 'PUBLISHED', 'PUBLIC', 'COMPETITION', $4)`,
		evA, evB, adminA, adminB)
	mustExec(`INSERT INTO event_clubs (event_id, club_id, is_primary) VALUES
		($1, $3, true),
		($1, $4, false),
		($2, $5, true)`,
		evA, evB, clubA, clubC, clubB)

	execAs := func(actor uuid.UUID, q string, args ...any) (int64, error) {
		var n int64
		err := database.WithUserContextTx(ctx, appPool, actor, func(tx pgx.Tx, _ *sqlc.Queries) error {
			tag, e := tx.Exec(ctx, q, args...)
			n = tag.RowsAffected()
			return e
		})
		return n, err
	}

	assertEventClubRow := func(label string, evID, clID uuid.UUID, wantPrimary bool) {
		t.Helper()
		var got bool
		if err := adminPool.QueryRow(ctx, `SELECT is_primary FROM public.event_clubs WHERE event_id = $1 AND club_id = $2`, evID, clID).Scan(&got); err != nil {
			t.Fatalf("%s: expected row (%s, %s) to exist, got err=%v", label, evID, clID, err)
		}
		if got != wantPrimary {
			t.Fatalf("%s: expected is_primary=%v, got %v", label, wantPrimary, got)
		}
	}
	assertNoEventClubRow := func(label string, evID, clID uuid.UUID) {
		t.Helper()
		var n int
		if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM public.event_clubs WHERE event_id = $1 AND club_id = $2`, evID, clID).Scan(&n); err != nil {
			t.Fatalf("%s: count failed: %v", label, err)
		}
		if n != 0 {
			t.Fatalf("%s: expected row (%s, %s) not to exist, found %d", label, evID, clID, n)
		}
	}

	// --- Denied (USING): cross-club modification of Club B's event association ---
	if n, err := execAs(adminA, `UPDATE public.event_clubs SET is_primary = false WHERE event_id = $1 AND club_id = $2`, evB, clubB); err != nil || n != 0 {
		t.Fatalf("Club A admin cross-club UPDATE expected 0 rows, got n=%d err=%v", n, err)
	}
	assertEventClubRow("after Club A admin denied cross-club UPDATE", evB, clubB, true)

	if n, err := execAs(coreA, `UPDATE public.event_clubs SET club_id = $3 WHERE event_id = $1 AND club_id = $2`, evB, clubB, clubA); err != nil || n != 0 {
		t.Fatalf("Club A core cross-club UPDATE expected 0 rows, got n=%d err=%v", n, err)
	}
	assertEventClubRow("after Club A core denied cross-club UPDATE", evB, clubB, true)
	assertNoEventClubRow("no hijacked row on evB for clubA", evB, clubA)

	// --- Denied (USING): collaborating Club C cannot promote itself to primary on Club A's event ---
	if n, err := execAs(adminC, `UPDATE public.event_clubs SET is_primary = true WHERE event_id = $1 AND club_id = $2`, evA, clubC); err != nil || n != 0 {
		t.Fatalf("collaborator Club C self-promotion expected 0 rows, got n=%d err=%v", n, err)
	}
	assertEventClubRow("collaborator Club C remains non-primary", evA, clubC, false)

	// --- Denied (WITH CHECK): Club A admin cannot reassign its own row onto Club B's event ---
	_, reassignErr := execAs(adminA, `UPDATE public.event_clubs SET event_id = $3 WHERE event_id = $1 AND club_id = $2`, evA, clubA, evB)
	assertRLSViolation(t, "Club A admin reassign own primary row to evB", reassignErr)
	assertEventClubRow("source row remains on evA", evA, clubA, true)
	assertNoEventClubRow("no reassigned row on evB", evB, clubA)

	// --- Denied (WITH CHECK): Club A admin cannot reassign collaborator row onto Club B's event ---
	_, collabReassignErr := execAs(adminA, `UPDATE public.event_clubs SET event_id = $3 WHERE event_id = $1 AND club_id = $2`, evA, clubC, evB)
	assertRLSViolation(t, "Club A admin reassign collaborator row to evB", collabReassignErr)
	assertEventClubRow("collaborator row remains on evA", evA, clubC, false)
	assertNoEventClubRow("no reassigned collab row on evB", evB, clubC)

	// --- Allowed: primary club CORE_MEMBER manages collaborator association on its own event ---
	if n, err := execAs(coreA, `UPDATE public.event_clubs SET club_id = $3 WHERE event_id = $1 AND club_id = $2`, evA, clubC, clubD); err != nil || n != 1 {
		t.Fatalf("primary club CORE_MEMBER collaborator swap expected n=1, got n=%d err=%v", n, err)
	}
	assertNoEventClubRow("old collab clubC replaced", evA, clubC)
	assertEventClubRow("new collab clubD present", evA, clubD, false)

	// --- Allowed: primary club CLUB_ADMIN can update own primary row on own event ---
	if n, err := execAs(adminA, `UPDATE public.event_clubs SET is_primary = false WHERE event_id = $1 AND club_id = $2`, evA, clubA); err != nil || n != 1 {
		t.Fatalf("primary club CLUB_ADMIN demote own primary row expected n=1, got n=%d err=%v", n, err)
	}
	assertEventClubRow("evA clubA updated to non-primary", evA, clubA, false)

	// --- Allowed: PLATFORM_ADMIN can restore primary flag across events ---
	if n, err := execAs(platformAdmin, `UPDATE public.event_clubs SET is_primary = true WHERE event_id = $1 AND club_id = $2`, evA, clubA); err != nil || n != 1 {
		t.Fatalf("PLATFORM_ADMIN UPDATE expected n=1, got n=%d err=%v", n, err)
	}
	assertEventClubRow("evA clubA restored to primary", evA, clubA, true)
}

func TestSecurityBatch1BAttendanceSessionsRLS(t *testing.T) {
	ctx, adminPool, appPool := openSecBatch1BPools(t)

	clubA, clubB, clubCollab := uuid.New(), uuid.New(), uuid.New()
	evA, evB := uuid.New(), uuid.New()
	adminA, coreA, adminB, adminCollab, platformAdmin := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	sessA, sessB := uuid.New(), uuid.New()
	allUsers := []uuid.UUID{adminA, coreA, adminB, adminCollab, platformAdmin}

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM attendance_sessions WHERE event_id IN ($1, $2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_clubs WHERE event_id IN ($1, $2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM club_memberships WHERE club_id IN ($1, $2, $3)`, clubA, clubB, clubCollab)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1, $2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM clubs WHERE id IN ($1, $2, $3)`, clubA, clubB, clubCollab)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}
	for _, u := range []struct {
		id   uuid.UUID
		role string
	}{
		{adminA, "STUDENT"},
		{coreA, "STUDENT"},
		{adminB, "STUDENT"},
		{adminCollab, "STUDENT"},
		{platformAdmin, "PLATFORM_ADMIN"},
	} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'B1B Sess User', $4::"GlobalRole")`,
			u.id, "b1b-as-"+u.id.String()[:8], "b1b-as-"+u.id.String()[:8]+"@example.com", u.role)
	}
	mustExec(`INSERT INTO clubs (id, name) VALUES ($1, $4), ($2, $5), ($3, $6)`,
		clubA, clubB, clubCollab,
		"B1B-SA-"+uuid.NewString()[:6],
		"B1B-SB-"+uuid.NewString()[:6],
		"B1B-SC-"+uuid.NewString()[:6])
	mustExec(`INSERT INTO club_memberships (id, user_id, club_id, role) VALUES
		(gen_random_uuid(), $1, $4, 'CLUB_ADMIN'),
		(gen_random_uuid(), $2, $4, 'CORE_MEMBER'),
		(gen_random_uuid(), $3, $5, 'CLUB_ADMIN')`,
		adminA, coreA, adminB, clubA, clubB)
	mustExec(`INSERT INTO club_memberships (id, user_id, club_id, role) VALUES (gen_random_uuid(), $1, $2, 'CLUB_ADMIN')`,
		adminCollab, clubCollab)
	mustExec(`INSERT INTO events (id, title, start_time, end_time, state, visibility, event_type, created_by) VALUES
		($1, 'B1B AS Event A', NOW()+INTERVAL '1 day', NOW()+INTERVAL '2 days', 'PUBLISHED', 'PUBLIC', 'COMPETITION', $3),
		($2, 'B1B AS Event B', NOW()+INTERVAL '1 day', NOW()+INTERVAL '2 days', 'PUBLISHED', 'PUBLIC', 'COMPETITION', $4)`,
		evA, evB, adminA, adminB)
	mustExec(`INSERT INTO event_clubs (event_id, club_id, is_primary) VALUES
		($1, $3, true),
		($1, $5, false),
		($2, $4, true)`,
		evA, evB, clubA, clubB, clubCollab)

	insertSession := func(actor, sid, evID uuid.UUID, title string) error {
		return database.WithUserContextTx(ctx, appPool, actor, func(tx pgx.Tx, _ *sqlc.Queries) error {
			_, err := tx.Exec(ctx, `
				INSERT INTO public.attendance_sessions (
					id, event_id, title, start_time, end_time, open_at, close_at, geofence_radius, qr_secret, created_by, updated_at
				) VALUES (
					$1, $2, $3, NOW()+INTERVAL '1 day', NOW()+INTERVAL '1 day 2 hours',
					NOW()+INTERVAL '23 hours', NOW()+INTERVAL '1 day 2 hours', 50, $4, $5, now()
				)
			`, sid, evID, title, strings.Repeat("a", 64), actor)
			return err
		})
	}
	execAs := func(actor uuid.UUID, q string, args ...any) (int64, error) {
		var n int64
		err := database.WithUserContextTx(ctx, appPool, actor, func(tx pgx.Tx, _ *sqlc.Queries) error {
			tag, e := tx.Exec(ctx, q, args...)
			n = tag.RowsAffected()
			return e
		})
		return n, err
	}
	sessionState := func(sid uuid.UUID) (uuid.UUID, string) {
		t.Helper()
		var ev uuid.UUID
		var title string
		if err := adminPool.QueryRow(ctx, `SELECT event_id, title FROM public.attendance_sessions WHERE id = $1`, sid).Scan(&ev, &title); err != nil {
			t.Fatalf("read session %s: %v", sid, err)
		}
		return ev, title
	}
	countSession := func(sid uuid.UUID) int {
		t.Helper()
		var n int
		if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM public.attendance_sessions WHERE id = $1`, sid).Scan(&n); err != nil {
			t.Fatalf("count session %s: %v", sid, err)
		}
		return n
	}

	// --- Allowed INSERT: primary club CLUB_ADMIN / CORE_MEMBER on own event ---
	if err := insertSession(adminA, sessA, evA, "Session A Initial"); err != nil {
		t.Fatalf("expected Club A admin INSERT on evA to succeed, got %v", err)
	}
	sessACore := uuid.New()
	if err := insertSession(coreA, sessACore, evA, "Session A Core"); err != nil {
		t.Fatalf("expected Club A core INSERT on evA to succeed, got %v", err)
	}
	if err := insertSession(adminB, sessB, evB, "Session B Initial"); err != nil {
		t.Fatalf("expected Club B admin INSERT on evB to succeed, got %v", err)
	}

	// --- Denied INSERT (WITH CHECK): cross-club and non-primary collaborator ---
	unauthSess1 := uuid.New()
	assertRLSViolation(t, "Club A admin INSERT session on Club B event", insertSession(adminA, unauthSess1, evB, "Hijacked"))
	if countSession(unauthSess1) != 0 {
		t.Fatalf("unauthorized session inserted for evB by Club A admin")
	}
	unauthSess2 := uuid.New()
	assertRLSViolation(t, "non-primary collaborator INSERT session on evA", insertSession(adminCollab, unauthSess2, evA, "Collab Attempt"))
	if countSession(unauthSess2) != 0 {
		t.Fatalf("unauthorized session inserted for evA by non-primary collaborator")
	}

	// --- Allowed UPDATE: primary club staff on own event ---
	if n, err := execAs(coreA, `UPDATE public.attendance_sessions SET title = 'Session A Updated' WHERE id = $1`, sessA); err != nil || n != 1 {
		t.Fatalf("expected Club A core UPDATE own session n=1, got n=%d err=%v", n, err)
	}
	if ev, title := sessionState(sessA); ev != evA || title != "Session A Updated" {
		t.Fatalf("unexpected sessA state after allowed update: ev=%s title=%q", ev, title)
	}

	// --- Denied UPDATE (USING): cross-club and non-primary collaborator ---
	if n, err := execAs(adminA, `UPDATE public.attendance_sessions SET title = 'Cross-Club Hijack' WHERE id = $1`, sessB); err != nil || n != 0 {
		t.Fatalf("expected Club A admin UPDATE Club B session denied (0 rows), got n=%d err=%v", n, err)
	}
	if ev, title := sessionState(sessB); ev != evB || title != "Session B Initial" {
		t.Fatalf("Club B session mutated by Club A admin: ev=%s title=%q", ev, title)
	}
	if n, err := execAs(adminCollab, `UPDATE public.attendance_sessions SET title = 'Collab Hijack' WHERE id = $1`, sessA); err != nil || n != 0 {
		t.Fatalf("expected non-primary collaborator UPDATE session denied (0 rows), got n=%d err=%v", n, err)
	}
	if ev, title := sessionState(sessA); ev != evA || title != "Session A Updated" {
		t.Fatalf("sessA mutated by non-primary collaborator: ev=%s title=%q", ev, title)
	}

	// --- Denied UPDATE (WITH CHECK): reassign session's event_id to unauthorized event ---
	_, moveErr := execAs(adminA, `UPDATE public.attendance_sessions SET event_id = $2 WHERE id = $1`, sessA, evB)
	assertRLSViolation(t, "Club A admin move sessA to Club B event", moveErr)
	if ev, title := sessionState(sessA); ev != evA || title != "Session A Updated" {
		t.Fatalf("sessA moved despite WITH CHECK denial: ev=%s title=%q", ev, title)
	}

	// --- Allowed INSERT & UPDATE: PLATFORM_ADMIN ---
	sessAdmin := uuid.New()
	if err := insertSession(platformAdmin, sessAdmin, evB, "Platform Session"); err != nil {
		t.Fatalf("expected PLATFORM_ADMIN INSERT to succeed, got %v", err)
	}
	if n, err := execAs(platformAdmin, `UPDATE public.attendance_sessions SET title = 'Platform Session Updated' WHERE id = $1`, sessAdmin); err != nil || n != 1 {
		t.Fatalf("expected PLATFORM_ADMIN UPDATE n=1, got n=%d err=%v", n, err)
	}
}
