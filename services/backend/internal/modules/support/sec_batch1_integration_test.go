package support

import (
	"context"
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

func TestSecurityBatch1SupportTicketsReadRLS(t *testing.T) {
	directURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	appURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if directURL == "" || appURL == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping support RLS test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(directURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping support RLS test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(appURL, ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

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
	h.MountRoutes(r, authn, authn)

	festA, festB := uuid.New(), uuid.New()
	owner, volunteerA, subheadA, srcA, srcB := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	ticketA, ticketB := uuid.New(), uuid.New()
	tokenA := "tok-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	tokenB := "tok-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	allUsers := []uuid.UUID{owner, volunteerA, subheadA, srcA, srcB}

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM support_tickets WHERE id IN ($1, $2)`, ticketA, ticketB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id IN ($1, $2)`, festA, festB)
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
		($1, $3, 'SupRLS A', NOW(), NOW()+INTERVAL '3 days', 'A', 'PUBLISHED'),
		($2, $4, 'SupRLS B', NOW(), NOW()+INTERVAL '3 days', 'B', 'PUBLISHED')`,
		festA, festB, "srlsa-"+uuid.NewString()[:8], "srlsb-"+uuid.NewString()[:8])

	for _, u := range allUsers {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'Sup User', 'PARTICIPANT')`,
			u, "srls-"+u.String()[:8], "srls-"+u.String()[:8]+"@example.com")
	}
	mustExec(`INSERT INTO fest_members (id, fest_id, email, user_id, fest_role, active) VALUES
		(gen_random_uuid(), $1, $6, $3, 'VOLUNTEER', true),
		(gen_random_uuid(), $1, $7, $4, 'SUBHEAD',   true),
		(gen_random_uuid(), $1, $8, $5, 'SRC',       true),
		(gen_random_uuid(), $2, $9, $10, 'SRC',      true)`,
		festA, festB, volunteerA, subheadA, srcA,
		"srls-"+volunteerA.String()[:8]+"@example.com",
		"srls-"+subheadA.String()[:8]+"@example.com",
		"srls-"+srcA.String()[:8]+"@example.com",
		"srls-"+srcB.String()[:8]+"@example.com",
		srcB)

	mustExec(`INSERT INTO support_tickets (id, fest_id, user_id, email, category, subject, body, status, access_token) VALUES
		($1, $3, $5, 'owner@example.com', 'GENERAL', 'Fest A Ticket', 'Need help A', 'OPEN', $6),
		($2, $4, NULL, 'other@example.com', 'GENERAL', 'Fest B Ticket', 'Need help B', 'OPEN', $7)`,
		ticketA, ticketB, festA, festB, owner, tokenA, tokenB)

	countAsUser := func(actor uuid.UUID, tID uuid.UUID) int {
		t.Helper()
		var n int
		err := database.WithUserContextTx(ctx, appPool, actor, func(tx pgx.Tx, _ *sqlc.Queries) error {
			return tx.QueryRow(ctx, `SELECT COUNT(*) FROM public.support_tickets WHERE id = $1`, tID).Scan(&n)
		})
		if err != nil {
			t.Fatalf("select ticket failed: %v", err)
		}
		return n
	}

	// VOLUNTEER must NOT see support tickets.
	if n := countAsUser(volunteerA, ticketA); n != 0 {
		t.Fatalf("VOLUNTEER must see 0 support tickets, got %d", n)
	}
	// Owner sees own ticket.
	if n := countAsUser(owner, ticketA); n != 1 {
		t.Fatalf("ticket owner should see 1 ticket, got %d", n)
	}
	// Authorized support staff (SUBHEAD, SRC) see Fest A ticket, NOT Fest B ticket.
	for _, tc := range []struct {
		name  string
		actor uuid.UUID
	}{
		{"subheadA", subheadA},
		{"srcA", srcA},
	} {
		if n := countAsUser(tc.actor, ticketA); n != 1 {
			t.Fatalf("%s should see Fest A ticket, got %d", tc.name, n)
		}
		if n := countAsUser(tc.actor, ticketB); n != 0 {
			t.Fatalf("%s must NOT see Fest B ticket, got %d", tc.name, n)
		}
	}
	// Cross-fest SRC B must NOT see Fest A ticket.
	if n := countAsUser(srcB, ticketA); n != 0 {
		t.Fatalf("cross-fest SRC B must see 0 Fest A tickets, got %d", n)
	}

	// Anonymous receipt-token lookup still succeeds via HTTP & fails for wrong token.
	okReq := httptest.NewRequestWithContext(ctx, http.MethodGet, "/support/tickets/"+tokenA, nil)
	okRec := httptest.NewRecorder()
	r.ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK {
		t.Fatalf("receipt lookup expected 200, got %d: %s", okRec.Code, okRec.Body.String())
	}
	badReq := httptest.NewRequestWithContext(ctx, http.MethodGet, "/support/tickets/wrong-token", nil)
	badRec := httptest.NewRecorder()
	r.ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusNotFound {
		t.Fatalf("wrong receipt expected 404, got %d", badRec.Code)
	}
}
