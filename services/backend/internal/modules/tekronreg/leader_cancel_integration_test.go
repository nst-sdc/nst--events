package tekronreg

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestLeaderCancelTransferAndConcurrentSafety(t *testing.T) {
	dbURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	if dbURL == "" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping leader cancel test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(dbURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping leader cancel test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	festID, eventID, teamID := uuid.New(), uuid.New(), uuid.New()
	uA, uB, uC := uuid.New(), uuid.New(), uuid.New()
	rA, rB, rC := uuid.New(), uuid.New(), uuid.New()
	joinCode := "LC" + strings.ToUpper(uuid.NewString()[:4])

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE payload->>'eventId' = $1`, eventID.String())
		_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_id = $1`, teamID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE id IN ($1,$2,$3)`, rA, rB, rC)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM teams WHERE id = $1`, teamID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, eventID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1,$2,$3)`, uA, uB, uC)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'LC Fest', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, "lc-"+festID.String()[:8])
	for _, u := range []uuid.UUID{uA, uB, uC} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'Member', 'PARTICIPANT')`, u, "sub-"+u.String()[:8], u.String()[:8]+"@example.com")
	}
	mustExec(`INSERT INTO events (id, fest_id, title, slug, event_type, state, visibility, fest_visibility, registration_state, registration_type, max_capacity, team_min, team_max, start_time, end_time, created_by, updated_at) VALUES ($1,$2,'LC Event',$3,'HACKATHON','PUBLISHED','PUBLIC','PUBLISHED','OPEN','TEAM',100,2,4,NOW()+INTERVAL '2 days',NOW()+INTERVAL '3 days',$4,NOW())`, eventID, festID, "lc-ev-"+eventID.String()[:8], uA)
	mustExec(`INSERT INTO teams (id, event_id, name, normalized_name, leader_id, join_code, status) VALUES ($1,$2,'Alpha','alpha',$3,$4,'FORMING')`, teamID, eventID, uA, joinCode)
	tc := func(suffix string) string { return strings.ToUpper(uuid.NewString()[:6]) + suffix }
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status, participation_role, ticket_code, registered_at) VALUES ($1,$2,$3,$4,'REGISTERED','ATTENDEE',$5,NOW()-INTERVAL '3 minutes')`, rA, eventID, uA, teamID, tc("A1"))
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status, participation_role, ticket_code, registered_at) VALUES ($1,$2,$3,$4,'REGISTERED','ATTENDEE',$5,NOW()-INTERVAL '2 minutes')`, rB, eventID, uB, teamID, tc("B2"))
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status, participation_role, ticket_code, registered_at) VALUES ($1,$2,$3,$4,'REGISTERED','ATTENDEE',$5,NOW()-INTERVAL '1 minute')`, rC, eventID, uC, teamID, tc("C3"))

	h := NewHandler(appPool, config.Config{PaymentsMode: "test"})
	r := chi.NewRouter()
	authn := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			if raw := req.Header.Get("X-Test-User"); raw != "" {
				req = req.WithContext(middleware.WithAuthenticatedUserID(req.Context(), uuid.MustParse(raw)))
			}
			next.ServeHTTP(w, req)
		})
	}
	r.Route("/v1", func(sub chi.Router) { h.MountRoutes(sub, authn, authn) })

	cancelReq := func(user, reg uuid.UUID) int {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodDelete, "/v1/tekron/registrations/"+reg.String(), nil)
		req.Header.Set("X-Test-User", user.String())
		rr := httptest.NewRecorder()
		r.ServeHTTP(rr, req)
		return rr.Code
	}

	// 1. Non-leader C cancels -> leader stays uA, team stays intact.
	if code := cancelReq(uC, rC); code != http.StatusOK {
		t.Fatalf("non-leader cancel failed: %d", code)
	}
	var leader uuid.UUID
	var status, codeAfter string
	if err := adminPool.QueryRow(ctx, `SELECT leader_id, status::text, join_code FROM teams WHERE id = $1`, teamID).Scan(&leader, &status, &codeAfter); err != nil {
		t.Fatalf("read team: %v", err)
	}
	if leader != uA || codeAfter != joinCode {
		t.Fatalf("non-leader cancel altered team: leader=%v code=%s", leader, codeAfter)
	}

	// Re-add C (registered after B) to test earliest-joined leadership transfer & concurrent cancel.
	rC2 := uuid.New()
	t.Cleanup(func() {
		_, _ = adminPool.Exec(context.Background(), `DELETE FROM event_registrations WHERE id = $1`, rC2)
	})
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status, participation_role, ticket_code, registered_at) VALUES ($1,$2,$3,$4,'REGISTERED','ATTENDEE',$5,NOW())`, rC2, eventID, uC, teamID, tc("C4"))

	// 2. Leader A cancels -> leadership transfers to earliest-joined confirmed member B; join_code preserved.
	if code := cancelReq(uA, rA); code != http.StatusOK {
		t.Fatalf("leader cancel failed: %d", code)
	}
	if err := adminPool.QueryRow(ctx, `SELECT leader_id, status::text, join_code FROM teams WHERE id = $1`, teamID).Scan(&leader, &status, &codeAfter); err != nil {
		t.Fatalf("read team after transfer: %v", err)
	}
	if leader != uB || codeAfter != joinCode || status == "CANCELLED" {
		t.Fatalf("expected leadership transfer to uB with preserved code, got leader=%v status=%s code=%s", leader, status, codeAfter)
	}

	// 3. Repeated cancellation of A fails safely without changing team.
	if code := cancelReq(uA, rA); code == http.StatusOK {
		t.Fatalf("expected repeated cancel to fail, got 200")
	}

	// 4. Concurrent cancellation of remaining members B (new leader) and C -> team ends CANCELLED cleanly.
	var wg sync.WaitGroup
	wg.Add(2)
	codes := make([]int, 2)
	go func() { defer wg.Done(); codes[0] = cancelReq(uB, rB) }()
	go func() { defer wg.Done(); codes[1] = cancelReq(uC, rC2) }()
	wg.Wait()
	if codes[0] != http.StatusOK || codes[1] != http.StatusOK {
		t.Fatalf("expected both concurrent cancels to succeed, got %v", codes)
	}
	var deletedAt *time.Time
	if err := adminPool.QueryRow(ctx, `SELECT status::text, deleted_at FROM teams WHERE id = $1`, teamID).Scan(&status, &deletedAt); err != nil {
		t.Fatalf("read cancelled team: %v", err)
	}
	if status != "CANCELLED" || deletedAt == nil {
		t.Fatalf("expected team CANCELLED with deleted_at set, got status=%s deleted_at=%v", status, deletedAt)
	}
}
