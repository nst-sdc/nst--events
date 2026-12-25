package certificate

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
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func openSecBatch1Pools(t *testing.T) (context.Context, *pgxpool.Pool, *database.AppPool) {
	t.Helper()
	directURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	appURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if directURL == "" || appURL == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping security batch 1 integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(directURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	t.Cleanup(adminPool.Close)
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping security batch 1 integration test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(appURL, ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	t.Cleanup(appPool.Close)
	return ctx, adminPool, appPool
}

func TestSecurityBatch1CertificatesRLSAndIssuance(t *testing.T) {
	ctx, adminPool, appPool := openSecBatch1Pools(t)

	h := NewHandler(appPool)
	r := chi.NewRouter()
	authn := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			if raw := req.Header.Get("X-Test-User"); raw != "" {
				req = req.WithContext(middleware.WithAuthenticatedUserID(req.Context(), uuid.MustParse(raw)))
			}
			next.ServeHTTP(w, req)
		})
	}
	r.Route("/v1", func(sub chi.Router) { h.MountRoutes(sub, authn) })

	festA, festB := uuid.New(), uuid.New()
	deptA, deptOther := uuid.New(), uuid.New()
	srcA, headA, headOtherDept, srcB := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	owner, outsider := uuid.New(), uuid.New()
	evA := uuid.New()
	evADirect := uuid.New()
	allUsers := []uuid.UUID{srcA, headA, headOtherDept, srcB, owner, outsider}
	allEvents := []uuid.UUID{evA, evADirect}

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_type = 'TEKRON_EVENT' AND entity_id = ANY($1)`, allEvents)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM certificates WHERE event_id = ANY($1)`, allEvents)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM check_ins WHERE event_id = ANY($1)`, allEvents)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id = ANY($1)`, allEvents)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id IN ($1, $2)`, festA, festB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id = ANY($1)`, allEvents)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM departments WHERE id IN ($1, $2)`, deptA, deptOther)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id IN ($1, $2)`, festA, festB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES
		($1, $3, 'SecFest A', NOW()-INTERVAL '5 days', NOW()+INTERVAL '1 day', 'A', 'PUBLISHED'),
		($2, $4, 'SecFest B', NOW()-INTERVAL '5 days', NOW()+INTERVAL '1 day', 'B', 'PUBLISHED')`,
		festA, festB, "seca-"+uuid.NewString()[:8], "secb-"+uuid.NewString()[:8])
	mustExec(`INSERT INTO departments (id, fest_id, slug, name) VALUES
		($1, $3, $4, 'Dept A'),
		($2, $3, $5, 'Dept Other')`,
		deptA, deptOther, festA, "da-"+uuid.NewString()[:8], "do-"+uuid.NewString()[:8])

	for _, u := range allUsers {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, $4, 'PARTICIPANT')`,
			u, "sec1-"+u.String()[:8], "sec1-"+u.String()[:8]+"@example.com", "User "+u.String()[:6])
	}
	mustExec(`INSERT INTO fest_members (id, fest_id, email, user_id, fest_role, department_id, active) VALUES
		(gen_random_uuid(), $1, $7,  $3, 'SRC',  NULL, true),
		(gen_random_uuid(), $1, $8,  $4, 'HEAD', $11,  true),
		(gen_random_uuid(), $1, $9,  $5, 'HEAD', $12,  true),
		(gen_random_uuid(), $2, $10, $6, 'SRC',  NULL, true)`,
		festA, festB, srcA, headA, headOtherDept, srcB,
		"sec1-"+srcA.String()[:8]+"@example.com",
		"sec1-"+headA.String()[:8]+"@example.com",
		"sec1-"+headOtherDept.String()[:8]+"@example.com",
		"sec1-"+srcB.String()[:8]+"@example.com",
		deptA, deptOther)

	mustExec(`INSERT INTO events (id, fest_id, department_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, registration_state, registration_type, cert_enabled, created_by) VALUES
		($1, $3, $4, $5, 'Sec Cert Event A',  NOW()-INTERVAL '2 days', NOW()-INTERVAL '1 day', 'PUBLISHED', 'PUBLIC', 'WORKSHOP', 'PUBLISHED', 'OPEN', 'INDIVIDUAL', true, $7),
		($2, $3, $4, $6, 'Sec Cert Direct A', NOW()-INTERVAL '2 days', NOW()-INTERVAL '1 day', 'PUBLISHED', 'PUBLIC', 'WORKSHOP', 'PUBLISHED', 'OPEN', 'INDIVIDUAL', true, $7)`,
		evA, evADirect, festA, deptA, "secev-"+uuid.NewString()[:8], "secdir-"+uuid.NewString()[:8], srcA)

	certID := uuid.New()
	mustExec(`INSERT INTO certificates (id, event_id, user_id, kind, name_snapshot, issued_at) VALUES ($1, $2, $3, 'PARTICIPATION', 'Owner Name', NOW())`,
		certID, evA, owner)

	regID := uuid.New()
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, ticket_code) VALUES ($1, $2, $3, 'REGISTERED', 'ATTENDEE', $4)`,
		regID, evADirect, owner, "SB"+uuid.NewString()[:6])
	mustExec(`INSERT INTO check_ins (id, event_id, registration_id, user_id, method, by_user_id) VALUES (gen_random_uuid(), $1, $2, $3, 'MANUAL', $4)`,
		evADirect, regID, owner, srcA)

	countVisible := func(actor uuid.UUID) int {
		t.Helper()
		var n int
		err := database.WithUserContextTx(ctx, appPool, actor, func(tx pgx.Tx, _ *sqlc.Queries) error {
			return tx.QueryRow(ctx, `SELECT COUNT(*) FROM public.certificates WHERE id = $1`, certID).Scan(&n)
		})
		if err != nil {
			t.Fatalf("select cert as %s failed: %v", actor, err)
		}
		return n
	}

	// --- Finding 2: certificates_read RLS ---
	if n := countVisible(owner); n != 1 {
		t.Fatalf("owner should see own certificate, got %d", n)
	}
	if n := countVisible(srcA); n != 1 {
		t.Fatalf("SRC of fest A should see event certificate, got %d", n)
	}
	if n := countVisible(headA); n != 1 {
		t.Fatalf("HEAD of dept A should see event certificate, got %d", n)
	}
	if n := countVisible(outsider); n != 0 {
		t.Fatalf("unrelated participant must see 0 certificates, got %d", n)
	}
	if n := countVisible(headOtherDept); n != 0 {
		t.Fatalf("HEAD of different department must see 0 certificates, got %d", n)
	}
	if n := countVisible(srcB); n != 0 {
		t.Fatalf("SRC of different fest must see 0 certificates, got %d", n)
	}

	// Public verification still works without auth and exposes only approved fields.
	req := httptest.NewRequestWithContext(ctx, http.MethodGet, "/v1/verify/"+certID.String(), nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("public verify = %d: %s", rec.Code, rec.Body.String())
	}
	var pub map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &pub); err != nil {
		t.Fatalf("decode verify response: %v", err)
	}
	if pub["status"] != "VALID" || pub["name"] != "Owner Name" || pub["eventTitle"] != "Sec Cert Event A" {
		t.Fatalf("unexpected verify payload: %+v", pub)
	}
	if _, leaked := pub["userId"]; leaked {
		t.Fatalf("public verify must not expose userId: %+v", pub)
	}
	if _, leaked := pub["user_id"]; leaked {
		t.Fatalf("public verify must not expose user_id: %+v", pub)
	}
	if _, leaked := pub["revokeReason"]; leaked {
		t.Fatalf("public verify must not expose revokeReason: %+v", pub)
	}

	// --- Batch 1A Item 1: Revoked cert verification never exposes revoke_reason ---
	revokedCertID := uuid.New()
	privateReason := "Private disciplinary note #9918"
	mustExec(`INSERT INTO certificates (id, event_id, user_id, kind, name_snapshot, issued_at, revoked_at, revoked_by, revoke_reason) VALUES ($1, $2, $3, 'WINNER', 'Owner Name', NOW()-INTERVAL '1 hour', NOW(), $4, $5)`,
		revokedCertID, evA, owner, srcA, privateReason)
	revReq := httptest.NewRequestWithContext(ctx, http.MethodGet, "/v1/verify/"+revokedCertID.String(), nil)
	revRec := httptest.NewRecorder()
	r.ServeHTTP(revRec, revReq)
	if revRec.Code != http.StatusOK {
		t.Fatalf("public verify revoked = %d: %s", revRec.Code, revRec.Body.String())
	}
	rawRevBody := revRec.Body.String()
	if strings.Contains(rawRevBody, privateReason) || strings.Contains(rawRevBody, "revokeReason") || strings.Contains(rawRevBody, "revoke_reason") {
		t.Fatalf("revoked public verify leaked revocation reason: %s", rawRevBody)
	}
	var revPub map[string]any
	if err := json.Unmarshal(revRec.Body.Bytes(), &revPub); err != nil {
		t.Fatalf("decode revoked verify response: %v", err)
	}
	if revPub["status"] != "REVOKED" || revPub["revokedAt"] == nil {
		t.Fatalf("expected REVOKED status with revokedAt, got %+v", revPub)
	}
	var fnResult string
	if err := adminPool.QueryRow(ctx, `SELECT pg_get_function_result('public.tekron_verify_certificate(uuid)'::regprocedure)`).Scan(&fnResult); err != nil {
		t.Fatalf("inspect tekron_verify_certificate result signature: %v", err)
	}
	if strings.Contains(fnResult, "revoke_reason") {
		t.Fatalf("tekron_verify_certificate result must not include revoke_reason: %s", fnResult)
	}

	// --- Batch 1A Item 4: downloadCertificate under strict certificates_read RLS ---
	dl := func(actor, id uuid.UUID) *httptest.ResponseRecorder {
		t.Helper()
		dReq := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/me/certificates/"+id.String()+"/download", nil)
		dReq.Header.Set("X-Test-User", actor.String())
		dRec := httptest.NewRecorder()
		r.ServeHTTP(dRec, dReq)
		return dRec
	}
	if res := dl(owner, certID); res.Code != http.StatusOK || res.Header().Get("Content-Type") != "application/pdf" || !strings.HasPrefix(res.Body.String(), "%PDF") {
		t.Fatalf("owner download failed: code=%d ct=%q len=%d", res.Code, res.Header().Get("Content-Type"), res.Body.Len())
	}
	if res := dl(outsider, certID); res.Code != http.StatusNotFound {
		t.Fatalf("unrelated participant download expected 404, got %d: %s", res.Code, res.Body.String())
	}
	if res := dl(srcA, certID); res.Code != http.StatusForbidden {
		t.Fatalf("event lead SRC download expected 403, got %d: %s", res.Code, res.Body.String())
	}
	if res := dl(headA, certID); res.Code != http.StatusForbidden {
		t.Fatalf("event lead HEAD download expected 403, got %d: %s", res.Code, res.Body.String())
	}
	if res := dl(owner, revokedCertID); res.Code != http.StatusConflict || !strings.Contains(res.Body.String(), "CERTIFICATE_REVOKED") {
		t.Fatalf("owner revoked download expected 409 CERTIFICATE_REVOKED, got %d: %s", res.Code, res.Body.String())
	}

	// --- Finding 3: tekron_issue_participation_certificates SQL authz & actor spoofing ---
	// 1. Missing current_user_id() -> rejected
	err := database.WithSystemTx(ctx, appPool, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var c int32
		return tx.QueryRow(ctx, `SELECT public.tekron_issue_participation_certificates($1, $2, '127.0.0.1')`, evADirect, srcA).Scan(&c)
	})
	if err == nil || !strings.Contains(err.Error(), "UNAUTHORIZED") {
		t.Fatalf("expected UNAUTHORIZED without current_user_id(), got %v", err)
	}

	// 2. Unauthorized callers (participant, wrong-dept HEAD, other-fest SRC) -> rejected
	for _, tc := range []struct {
		name  string
		actor uuid.UUID
	}{
		{"outsider", outsider},
		{"other_dept_head", headOtherDept},
		{"other_fest_src", srcB},
	} {
		err := database.WithUserContextTx(ctx, appPool, tc.actor, func(tx pgx.Tx, _ *sqlc.Queries) error {
			var c int32
			return tx.QueryRow(ctx, `SELECT public.tekron_issue_participation_certificates($1, $2, '127.0.0.1')`, evADirect, tc.actor).Scan(&c)
		})
		if err == nil || !strings.Contains(err.Error(), "FORBIDDEN") {
			t.Fatalf("expected FORBIDDEN for %s, got %v", tc.name, err)
		}
	}

	// 3. Authorized lead attempting actor spoofing -> rejected with ACTOR_MISMATCH
	err = database.WithUserContextTx(ctx, appPool, srcA, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var c int32
		return tx.QueryRow(ctx, `SELECT public.tekron_issue_participation_certificates($1, $2, '127.0.0.1')`, evADirect, outsider).Scan(&c)
	})
	if err == nil || !strings.Contains(err.Error(), "ACTOR_MISMATCH") {
		t.Fatalf("expected ACTOR_MISMATCH when spoofing p_actor_id, got %v", err)
	}

	// 4. Authorized lead with NULL p_actor_id -> succeeds and attributes audit log to current_user_id()
	var issued int32
	err = database.WithUserContextTx(ctx, appPool, headA, func(tx pgx.Tx, _ *sqlc.Queries) error {
		return tx.QueryRow(ctx, `SELECT public.tekron_issue_participation_certificates($1, NULL, '127.0.0.1')`, evADirect).Scan(&issued)
	})
	if err != nil || issued != 1 {
		t.Fatalf("expected authorized issuance issued=1, got issued=%d err=%v", issued, err)
	}
	var actorLogged uuid.UUID
	if err := adminPool.QueryRow(ctx, `SELECT actor_id FROM audit_logs WHERE entity_type = 'TEKRON_EVENT' AND entity_id = $1 AND action = 'CERTIFICATES_ISSUED' LIMIT 1`, evADirect).Scan(&actorLogged); err != nil {
		t.Fatalf("query audit log: %v", err)
	}
	if actorLogged != headA {
		t.Fatalf("expected audit actor_id=%s (current_user_id), got %s", headA, actorLogged)
	}
}

func TestSecurityBatch1EventResultsInsertRLS(t *testing.T) {
	ctx, adminPool, appPool := openSecBatch1Pools(t)

	clubA, clubB := uuid.New(), uuid.New()
	evA, evB := uuid.New(), uuid.New()
	adminA, mentorA, winner := uuid.New(), uuid.New(), uuid.New()

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_results WHERE event_id IN ($1, $2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_clubs WHERE event_id IN ($1, $2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM club_memberships WHERE club_id IN ($1, $2)`, clubA, clubB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1, $2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM clubs WHERE id IN ($1, $2)`, clubA, clubB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2, $3)`, adminA, mentorA, winner)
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
		{mentorA, "FACULTY_MENTOR"},
		{winner, "STUDENT"},
	} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'Club User', $4::"GlobalRole")`,
			u.id, "cl-"+u.id.String()[:8], "cl-"+u.id.String()[:8]+"@example.com", u.role)
	}
	mustExec(`INSERT INTO clubs (id, name) VALUES ($1, $3), ($2, $4)`,
		clubA, clubB, "ClubA-"+uuid.NewString()[:6], "ClubB-"+uuid.NewString()[:6])
	mustExec(`INSERT INTO club_memberships (id, user_id, club_id, role) VALUES
		(gen_random_uuid(), $1, $3, 'CLUB_ADMIN'),
		(gen_random_uuid(), $2, $3, 'FACULTY_MENTOR')`,
		adminA, mentorA, clubA)
	mustExec(`INSERT INTO events (id, title, start_time, end_time, state, visibility, event_type, created_by) VALUES
		($1, 'Club A Event', NOW()-INTERVAL '2 days', NOW()-INTERVAL '1 day', 'PUBLISHED', 'PUBLIC', 'COMPETITION', $3),
		($2, 'Club B Event', NOW()-INTERVAL '2 days', NOW()-INTERVAL '1 day', 'PUBLISHED', 'PUBLIC', 'COMPETITION', $3)`,
		evA, evB, adminA)
	mustExec(`INSERT INTO event_clubs (event_id, club_id, is_primary) VALUES ($1, $3, true), ($2, $4, true)`,
		evA, evB, clubA, clubB)

	tryInsert := func(actor, evID, targetUser uuid.UUID) error {
		return database.WithUserContextTx(ctx, appPool, actor, func(tx pgx.Tx, _ *sqlc.Queries) error {
			_, err := tx.Exec(ctx, `
				INSERT INTO public.event_results (id, event_id, user_id, result_type, created_by)
				VALUES (gen_random_uuid(), $1, $2, 'WINNER', $3)
			`, evID, targetUser, actor)
			return err
		})
	}

	// Club A CLUB_ADMIN cannot insert result for Club B's event.
	if err := tryInsert(adminA, evB, winner); err == nil {
		t.Fatalf("expected Club A CLUB_ADMIN insert on Club B event to be denied by RLS")
	}
	// Club A FACULTY_MENTOR cannot insert result for Club B's event.
	if err := tryInsert(mentorA, evB, winner); err == nil {
		t.Fatalf("expected Club A FACULTY_MENTOR insert on Club B event to be denied by RLS")
	}
	// Club A CLUB_ADMIN can insert result for Club A's own event.
	if err := tryInsert(adminA, evA, winner); err != nil {
		t.Fatalf("expected Club A CLUB_ADMIN insert on Club A event to succeed, got %v", err)
	}
	// Club A FACULTY_MENTOR can insert result for Club A's own event (different winner row).
	if err := tryInsert(mentorA, evA, adminA); err != nil {
		t.Fatalf("expected Club A FACULTY_MENTOR insert on Club A event to succeed, got %v", err)
	}
}

func TestSecurityBatch1AEventResultsUpdateAndEventClubsRLS(t *testing.T) {
	ctx, adminPool, appPool := openSecBatch1Pools(t)

	clubA, clubB, clubC := uuid.New(), uuid.New(), uuid.New()
	evA, evB, evANew := uuid.New(), uuid.New(), uuid.New()
	adminA, mentorA, adminB, adminC, winner := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	resA, resB := uuid.New(), uuid.New()

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_results WHERE event_id IN ($1, $2, $3)`, evA, evB, evANew)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_clubs WHERE event_id IN ($1, $2, $3)`, evA, evB, evANew)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM club_memberships WHERE club_id IN ($1, $2, $3)`, clubA, clubB, clubC)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1, $2, $3)`, evA, evB, evANew)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM clubs WHERE id IN ($1, $2, $3)`, clubA, clubB, clubC)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2, $3, $4, $5)`, adminA, mentorA, adminB, adminC, winner)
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
		{mentorA, "FACULTY_MENTOR"},
		{adminB, "STUDENT"},
		{adminC, "STUDENT"},
		{winner, "STUDENT"},
	} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'Club User', $4::"GlobalRole")`,
			u.id, "b1a-"+u.id.String()[:8], "b1a-"+u.id.String()[:8]+"@example.com", u.role)
	}
	mustExec(`INSERT INTO clubs (id, name) VALUES ($1, $4), ($2, $5), ($3, $6)`,
		clubA, clubB, clubC, "B1A-A-"+uuid.NewString()[:6], "B1A-B-"+uuid.NewString()[:6], "B1A-C-"+uuid.NewString()[:6])
	mustExec(`INSERT INTO club_memberships (id, user_id, club_id, role) VALUES
		(gen_random_uuid(), $1, $5, 'CLUB_ADMIN'),
		(gen_random_uuid(), $2, $5, 'FACULTY_MENTOR'),
		(gen_random_uuid(), $3, $6, 'CLUB_ADMIN'),
		(gen_random_uuid(), $4, $7, 'CLUB_ADMIN')`,
		adminA, mentorA, adminB, adminC, clubA, clubB, clubC)
	mustExec(`INSERT INTO events (id, title, start_time, end_time, state, visibility, event_type, created_by) VALUES
		($1, 'B1A Event A',     NOW()-INTERVAL '2 days', NOW()-INTERVAL '1 day', 'PUBLISHED', 'PUBLIC', 'COMPETITION', $4),
		($2, 'B1A Event B',     NOW()-INTERVAL '2 days', NOW()-INTERVAL '1 day', 'PUBLISHED', 'PUBLIC', 'COMPETITION', $5),
		($3, 'B1A Event A New', NOW()-INTERVAL '2 days', NOW()-INTERVAL '1 day', 'DRAFT',     'PUBLIC', 'COMPETITION', $4)`,
		evA, evB, evANew, adminA, adminB)
	mustExec(`INSERT INTO event_clubs (event_id, club_id, is_primary) VALUES ($1, $3, true), ($2, $4, true)`,
		evA, evB, clubA, clubB)
	mustExec(`INSERT INTO event_results (id, event_id, user_id, result_type, created_by) VALUES
		($1, $3, $5, 'WINNER', $6),
		($2, $4, $5, 'WINNER', $7)`,
		resA, resB, evA, evB, winner, adminA, adminB)

	// --- Batch 1A Item 2: event_results UPDATE RLS ---
	execRows := func(actor uuid.UUID, q string, args ...any) (int64, error) {
		var n int64
		err := database.WithUserContextTx(ctx, appPool, actor, func(tx pgx.Tx, _ *sqlc.Queries) error {
			tag, execErr := tx.Exec(ctx, q, args...)
			n = tag.RowsAffected()
			return execErr
		})
		return n, err
	}

	// Own-club UPDATE allowed for CLUB_ADMIN and FACULTY_MENTOR.
	if n, err := execRows(adminA, `UPDATE public.event_results SET result_type = 'RUNNER_UP' WHERE id = $1`, resA); err != nil || n != 1 {
		t.Fatalf("expected Club A admin UPDATE own result n=1, got n=%d err=%v", n, err)
	}
	if n, err := execRows(mentorA, `UPDATE public.event_results SET result_type = 'SECOND_RUNNER_UP' WHERE id = $1`, resA); err != nil || n != 1 {
		t.Fatalf("expected Club A mentor UPDATE own result n=1, got n=%d err=%v", n, err)
	}

	// Cross-club UPDATE denied (RLS hides row from USING -> 0 rows affected).
	if n, err := execRows(adminA, `UPDATE public.event_results SET result_type = 'TOP_10' WHERE id = $1`, resB); err != nil || n != 0 {
		t.Fatalf("expected Club A admin UPDATE Club B result denied (0 rows), got n=%d err=%v", n, err)
	}
	if n, err := execRows(mentorA, `UPDATE public.event_results SET result_type = 'TOP_10' WHERE id = $1`, resB); err != nil || n != 0 {
		t.Fatalf("expected Club A mentor UPDATE Club B result denied (0 rows), got n=%d err=%v", n, err)
	}

	// Reassigning own event result to Club B's event must fail WITH CHECK.
	if _, err := execRows(adminA, `UPDATE public.event_results SET event_id = $2 WHERE id = $1`, resA, evB); err == nil {
		t.Fatalf("expected reassigning event_result to Club B event to be rejected by WITH CHECK")
	}

	// --- Batch 1A Item 3: event_clubs INSERT and DELETE RLS ---
	// Allowed: event creator inserts primary club row for newly created event.
	if _, err := execRows(adminA, `INSERT INTO public.event_clubs (event_id, club_id, is_primary) VALUES ($1, $2, true)`, evANew, clubA); err != nil {
		t.Fatalf("expected creator INSERT primary event_club to succeed, got %v", err)
	}
	// Allowed: primary club admin adds collaborating clubs (B and C) to Club A's event.
	if _, err := execRows(adminA, `INSERT INTO public.event_clubs (event_id, club_id, is_primary) VALUES ($1, $2, false)`, evA, clubB); err != nil {
		t.Fatalf("expected Club A primary admin INSERT collaborator clubB to succeed, got %v", err)
	}
	if _, err := execRows(adminA, `INSERT INTO public.event_clubs (event_id, club_id, is_primary) VALUES ($1, $2, false)`, evA, clubC); err != nil {
		t.Fatalf("expected Club A primary admin INSERT collaborator clubC to succeed, got %v", err)
	}
	// Denied: Club A admin cannot attach Club A to Club B's event (unscoped club-role INSERT branch removed).
	if _, err := execRows(adminA, `INSERT INTO public.event_clubs (event_id, club_id, is_primary) VALUES ($1, $2, false)`, evB, clubA); err == nil {
		t.Fatalf("expected Club A admin attaching clubA to Club B event to be denied by RLS")
	}
	// Denied: Club A admin cannot attach Club C to Club B's event (primary_ec correlation fixed).
	if _, err := execRows(adminA, `INSERT INTO public.event_clubs (event_id, club_id, is_primary) VALUES ($1, $2, false)`, evB, clubC); err == nil {
		t.Fatalf("expected Club A admin attaching clubC to Club B event to be denied by RLS")
	}

	// Denied: Club A admin cannot delete Club B's primary row on Club B's event.
	if n, err := execRows(adminA, `DELETE FROM public.event_clubs WHERE event_id = $1 AND club_id = $2`, evB, clubB); err != nil || n != 0 {
		t.Fatalf("expected Club A admin DELETE Club B row denied (0 rows), got n=%d err=%v", n, err)
	}
	// Denied: Collaborator Club C admin cannot delete Club A's primary row on Club A's event.
	if n, err := execRows(adminC, `DELETE FROM public.event_clubs WHERE event_id = $1 AND club_id = $2`, evA, clubA); err != nil || n != 0 {
		t.Fatalf("expected collaborator Club C admin DELETE Club A primary row denied (0 rows), got n=%d err=%v", n, err)
	}
	// Allowed: Collaborator Club C admin can remove its own club's row from Club A's event.
	if n, err := execRows(adminC, `DELETE FROM public.event_clubs WHERE event_id = $1 AND club_id = $2`, evA, clubC); err != nil || n != 1 {
		t.Fatalf("expected collaborator Club C admin DELETE own row n=1, got n=%d err=%v", n, err)
	}
	// Allowed: Primary Club A admin can remove collaborator Club B from Club A's event.
	if n, err := execRows(adminA, `DELETE FROM public.event_clubs WHERE event_id = $1 AND club_id = $2`, evA, clubB); err != nil || n != 1 {
		t.Fatalf("expected primary Club A admin DELETE collaborator clubB n=1, got n=%d err=%v", n, err)
	}
}
