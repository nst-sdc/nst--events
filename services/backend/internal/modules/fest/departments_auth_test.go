package fest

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
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestListDepartmentsRequiresActiveFestMember(t *testing.T) {
	directURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	appURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if directURL == "" || appURL == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping departments auth test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(directURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping departments auth test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(appURL, ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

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
	h.MountStaffRoutes(r, authn)

	festID := uuid.New()
	staffID := uuid.New()
	outsiderID := uuid.New()

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2)`, staffID, outsiderID)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}
	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'Dept Fest', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, "dfest-"+uuid.NewString()[:8])
	for _, uid := range []uuid.UUID{staffID, outsiderID} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'Dept User', 'PARTICIPANT')`,
			uid, "sub-"+uid.String()[:8], "df-"+uid.String()[:8]+"@example.com")
	}
	mustExec(`INSERT INTO fest_members (id, fest_id, email, user_id, fest_role, active) VALUES (gen_random_uuid(), $1, $2, $3, 'SRC', true)`,
		festID, "df-"+staffID.String()[:8]+"@example.com", staffID)

	doGet := func(uid uuid.UUID) int {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/staff/departments?festId="+festID.String(), nil)
		req.Header.Set("X-Test-User", uid.String())
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec.Code
	}

	if code := doGet(outsiderID); code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-staff user, got %d", code)
	}
	if code := doGet(staffID); code != http.StatusOK {
		t.Fatalf("expected 200 for active staff member, got %d", code)
	}
}
