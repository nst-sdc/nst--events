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
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestIssueForEventGuardrailsIntegration(t *testing.T) {
	directURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	appURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if directURL == "" || appURL == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping certificate integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(directURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping certificate integration test", err)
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
	r.Route("/v1", func(sub chi.Router) { h.MountRoutes(sub, authn) })

	festID := uuid.New()
	staffID := uuid.New()
	eligibleUser := uuid.New()
	cancelledUser := uuid.New()
	evDisabled := uuid.New()
	evOngoing := uuid.New()
	evReady := uuid.New()
	allEvents := []uuid.UUID{evDisabled, evOngoing, evReady}

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_type = 'TEKRON_EVENT' AND entity_id = ANY($1)`, allEvents)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM certificates WHERE event_id = ANY($1)`, allEvents)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM check_ins WHERE event_id = ANY($1)`, allEvents)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id = ANY($1)`, allEvents)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id = ANY($1)`, allEvents)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2, $3)`, staffID, eligibleUser, cancelledUser)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'Cert Fest', NOW()-INTERVAL '5 days', NOW()+INTERVAL '1 day', 'Campus', 'PUBLISHED')`, festID, "certfest-"+uuid.NewString()[:8])
	for _, u := range []struct {
		id   uuid.UUID
		name string
	}{
		{staffID, "Cert Staff"},
		{eligibleUser, "Eligible Participant"},
		{cancelledUser, "Cancelled Participant"},
	} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, $4, 'PARTICIPANT')`,
			u.id, "sub-"+u.id.String()[:8], "cert-"+u.id.String()[:8]+"@example.com", u.name)
	}
	mustExec(`INSERT INTO fest_members (id, fest_id, email, user_id, fest_role, department_id, active) VALUES (gen_random_uuid(), $1, $2, $3, 'SRC', NULL, true)`,
		festID, "cert-"+staffID.String()[:8]+"@example.com", staffID)

	mustExec(`INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, registration_state, registration_type, cert_enabled, created_by) VALUES
		($1, $4, $5, 'Disabled Cert Event', NOW()-INTERVAL '2 days', NOW()-INTERVAL '1 day', 'PUBLISHED', 'PUBLIC', 'WORKSHOP', 'PUBLISHED', 'OPEN', 'INDIVIDUAL', false, $8),
		($2, $4, $6, 'Ongoing Cert Event',  NOW()-INTERVAL '1 hour', NOW()+INTERVAL '2 hours', 'PUBLISHED', 'PUBLIC', 'WORKSHOP', 'PUBLISHED', 'OPEN', 'INDIVIDUAL', true,  $8),
		($3, $4, $7, 'Ended Cert Event',    NOW()-INTERVAL '2 days', NOW()-INTERVAL '1 day', 'PUBLISHED', 'PUBLIC', 'WORKSHOP', 'PUBLISHED', 'OPEN', 'INDIVIDUAL', true,  $8)`,
		evDisabled, evOngoing, evReady, festID,
		"cd-"+uuid.NewString()[:8], "co-"+uuid.NewString()[:8], "cr-"+uuid.NewString()[:8], staffID)

	regEligible := uuid.New()
	regCancelled := uuid.New()
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, ticket_code) VALUES
		($1, $3, $4, 'REGISTERED', 'ATTENDEE', $6),
		($2, $3, $5, 'CANCELLED',  'ATTENDEE', $7)`,
		regEligible, regCancelled, evReady, eligibleUser, cancelledUser, "CE"+uuid.NewString()[:6], "CC"+uuid.NewString()[:6])
	mustExec(`INSERT INTO check_ins (id, event_id, registration_id, user_id, method, by_user_id) VALUES
		(gen_random_uuid(), $1, $2, $4, 'MANUAL', $6),
		(gen_random_uuid(), $1, $3, $5, 'MANUAL', $6)`,
		evReady, regEligible, regCancelled, eligibleUser, cancelledUser, staffID)

	postIssue := func(evID uuid.UUID) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/staff/events/"+evID.String()+"/certificates/issue", nil)
		req.Header.Set("X-Test-User", staffID.String())
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}
	parseCode := func(rec *httptest.ResponseRecorder) string {
		var body struct {
			Code string `json:"code"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &body)
		return body.Code
	}

	// 1. cert_enabled = false -> rejected with 409 CERTIFICATES_DISABLED.
	disRec := postIssue(evDisabled)
	if disRec.Code != http.StatusConflict || parseCode(disRec) != "CERTIFICATES_DISABLED" {
		t.Fatalf("expected 409 CERTIFICATES_DISABLED, got %d (%s)", disRec.Code, disRec.Body.String())
	}

	// 2. Event not yet ended -> rejected with 409 EVENT_NOT_ENDED.
	ongRec := postIssue(evOngoing)
	if ongRec.Code != http.StatusConflict || parseCode(ongRec) != "EVENT_NOT_ENDED" {
		t.Fatalf("expected 409 EVENT_NOT_ENDED, got %d (%s)", ongRec.Code, ongRec.Body.String())
	}

	// 3. Ended + cert_enabled = true -> issues only for eligible REGISTERED check-in, excludes CANCELLED, writes audit log.
	okRec := postIssue(evReady)
	if okRec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d (%s)", okRec.Code, okRec.Body.String())
	}
	var issuedResp struct {
		Issued int64 `json:"issued"`
	}
	_ = json.Unmarshal(okRec.Body.Bytes(), &issuedResp)
	if issuedResp.Issued != 1 {
		t.Fatalf("expected issued=1 (eligible only), got %d", issuedResp.Issued)
	}

	var certCount, auditCount int
	if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM certificates WHERE event_id = $1 AND user_id = $2 AND kind = 'PARTICIPATION'`, evReady, eligibleUser).Scan(&certCount); err != nil {
		t.Fatalf("count eligible cert: %v", err)
	}
	if certCount != 1 {
		t.Fatalf("expected 1 cert for eligible user, got %d", certCount)
	}
	if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM certificates WHERE event_id = $1 AND user_id = $2`, evReady, cancelledUser).Scan(&certCount); err != nil {
		t.Fatalf("count cancelled cert: %v", err)
	}
	if certCount != 0 {
		t.Fatalf("expected 0 certs for cancelled user, got %d", certCount)
	}
	if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM audit_logs WHERE entity_type = 'TEKRON_EVENT' AND entity_id = $1 AND action = 'CERTIFICATES_ISSUED' AND actor_id = $2`, evReady, staffID).Scan(&auditCount); err != nil {
		t.Fatalf("count audit log: %v", err)
	}
	if auditCount != 1 {
		t.Fatalf("expected 1 CERTIFICATES_ISSUED audit log, got %d", auditCount)
	}

	// 4. Duplicate issuance -> issued=0, still only 1 certificate and 1 audit log.
	dupRec := postIssue(evReady)
	if dupRec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK on duplicate issue, got %d (%s)", dupRec.Code, dupRec.Body.String())
	}
	_ = json.Unmarshal(dupRec.Body.Bytes(), &issuedResp)
	if issuedResp.Issued != 0 {
		t.Fatalf("expected issued=0 on duplicate retry, got %d", issuedResp.Issued)
	}
	if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM audit_logs WHERE entity_type = 'TEKRON_EVENT' AND entity_id = $1 AND action = 'CERTIFICATES_ISSUED'`, evReady).Scan(&auditCount); err != nil {
		t.Fatalf("recount audit log: %v", err)
	}
	if auditCount != 1 {
		t.Fatalf("expected still 1 audit log after duplicate retry, got %d", auditCount)
	}
}
