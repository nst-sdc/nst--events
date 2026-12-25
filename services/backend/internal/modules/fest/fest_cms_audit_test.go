package fest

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

func TestFestCMSValidationAndAuditLogs(t *testing.T) {
	directURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	appURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if directURL == "" || appURL == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping CMS audit test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(directURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping CMS audit test", err)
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
	festSlug := "cms-" + uuid.NewString()[:8]
	srcID := uuid.New()
	var createdSponsorID, createdSchedID, createdFaqID string

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE actor_id = $1`, srcID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM sponsors WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM schedule_items WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM faq_items WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = $1`, srcID)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'CMS Fest', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, festSlug)
	mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'CMS SRC', 'PARTICIPANT')`,
		srcID, "sub-"+srcID.String()[:8], "cms-"+srcID.String()[:8]+"@example.com")
	mustExec(`INSERT INTO fest_members (id, fest_id, email, user_id, fest_role, department_id, active) VALUES (gen_random_uuid(), $1, $2, $3, 'SRC', NULL, true)`,
		festID, "cms-"+srcID.String()[:8]+"@example.com", srcID)

	doReq := func(method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Test-User", srcID.String())
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	startISO := time.Now().UTC().Add(24 * time.Hour).Format(time.RFC3339)
	endISO := time.Now().UTC().Add(26 * time.Hour).Format(time.RFC3339)

	// 1. Malformed eventId must be rejected with 400 Bad Request.
	badSched := doReq(http.MethodPost, "/staff/fests/"+festSlug+"/schedule", `{"title":"Bad Event Ref","eventId":"not-a-uuid","startsAt":"`+startISO+`","endsAt":"`+endISO+`"}`)
	if badSched.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for malformed eventId, got %d: %s", badSched.Code, badSched.Body.String())
	}

	// 2. Create -> Update -> Delete for Sponsor, Schedule, and FAQ must write UPDATE and DELETE audit logs.
	spRec := doReq(http.MethodPost, "/staff/fests/"+festSlug+"/sponsors", `{"name":"Acme","logoUrl":"https://cdn.example.com/a.png","tier":"Title"}`)
	if spRec.Code != http.StatusCreated {
		t.Fatalf("create sponsor = %d: %s", spRec.Code, spRec.Body.String())
	}
	var idResp struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(spRec.Body.Bytes(), &idResp)
	createdSponsorID = idResp.ID
	if rec := doReq(http.MethodPatch, "/staff/sponsors/"+createdSponsorID, `{"name":"Acme v2","logoUrl":"https://cdn.example.com/a.png","tier":"Gold","visible":true}`); rec.Code != http.StatusOK {
		t.Fatalf("update sponsor = %d: %s", rec.Code, rec.Body.String())
	}
	if rec := doReq(http.MethodDelete, "/staff/sponsors/"+createdSponsorID, ""); rec.Code != http.StatusOK {
		t.Fatalf("delete sponsor = %d", rec.Code)
	}

	scRec := doReq(http.MethodPost, "/staff/fests/"+festSlug+"/schedule", `{"title":"Opening","startsAt":"`+startISO+`","endsAt":"`+endISO+`","venue":"Hall"}`)
	if scRec.Code != http.StatusCreated {
		t.Fatalf("create schedule = %d: %s", scRec.Code, scRec.Body.String())
	}
	_ = json.Unmarshal(scRec.Body.Bytes(), &idResp)
	createdSchedID = idResp.ID
	if rec := doReq(http.MethodPatch, "/staff/schedule/"+createdSchedID, `{"title":"Opening v2","startsAt":"`+startISO+`","endsAt":"`+endISO+`","venue":"Hall 2","visible":true}`); rec.Code != http.StatusOK {
		t.Fatalf("update schedule = %d: %s", rec.Code, rec.Body.String())
	}
	if rec := doReq(http.MethodDelete, "/staff/schedule/"+createdSchedID, ""); rec.Code != http.StatusOK {
		t.Fatalf("delete schedule = %d", rec.Code)
	}

	fqRec := doReq(http.MethodPost, "/staff/fests/"+festSlug+"/faqs", `{"question":"Q1?","answer":"A1"}`)
	if fqRec.Code != http.StatusCreated {
		t.Fatalf("create faq = %d: %s", fqRec.Code, fqRec.Body.String())
	}
	_ = json.Unmarshal(fqRec.Body.Bytes(), &idResp)
	createdFaqID = idResp.ID
	if rec := doReq(http.MethodPatch, "/staff/faqs/"+createdFaqID, `{"question":"Q1 v2?","answer":"A1 v2","visible":true}`); rec.Code != http.StatusOK {
		t.Fatalf("update faq = %d: %s", rec.Code, rec.Body.String())
	}
	if rec := doReq(http.MethodDelete, "/staff/faqs/"+createdFaqID, ""); rec.Code != http.StatusOK {
		t.Fatalf("delete faq = %d", rec.Code)
	}

	for _, action := range []string{
		"CMS_SPONSOR_UPDATE", "CMS_SPONSOR_DELETE",
		"CMS_SCHEDULE_UPDATE", "CMS_SCHEDULE_DELETE",
		"CMS_FAQ_UPDATE", "CMS_FAQ_DELETE",
	} {
		var count int
		if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM audit_logs WHERE actor_id = $1 AND action = $2`, srcID, action).Scan(&count); err != nil {
			t.Fatalf("count audit %s: %v", action, err)
		}
		if count != 1 {
			t.Fatalf("expected 1 audit log for %s, got %d", action, count)
		}
	}
}
