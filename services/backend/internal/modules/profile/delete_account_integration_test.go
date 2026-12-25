package profile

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

func TestDeleteAccountGuardrailsAndIdempotencyIntegration(t *testing.T) {
	directURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	appURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if directURL == "" || appURL == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping deleteAccount integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(directURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping deleteAccount integration test", err)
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
	h.MountRoutes(r, authn)

	festID := uuid.New()
	eventID := uuid.New()
	uActiveReg := uuid.New()
	uPendingRefund := uuid.New()
	uClean := uuid.New()
	allUsers := []uuid.UUID{uActiveReg, uPendingRefund, uClean}
	regActive := uuid.New()
	regRefund := uuid.New()
	regWaitlist := uuid.New()
	payRefund := uuid.New()

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM payments WHERE id = $1`, payRefund)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE id IN ($1, $2, $3)`, regActive, regRefund, regWaitlist)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, eventID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM participant_profiles WHERE user_id = ANY($1)`, allUsers)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'DA Fest', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, "dafest-"+uuid.NewString()[:8])
	for _, uid := range allUsers {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'DA User', 'PARTICIPANT')`,
			uid, "sub-"+uid.String()[:8], "da-"+uid.String()[:8]+"@example.com")
		mustExec(`INSERT INTO participant_profiles (user_id, organisation_raw, phone, terms_version, terms_accepted_at, is_internal) VALUES ($1, 'Test College', '+919876543210', 1, NOW(), false)`, uid)
	}
	mustExec(`INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, is_paid, price_paise, max_capacity, registration_state, registration_type, created_by) VALUES ($1, $2, $3, 'DA Event', NOW()+INTERVAL '2 days', NOW()+INTERVAL '3 days', 'PUBLISHED', 'PUBLIC', 'COMPETITION', 'PUBLISHED', true, 10000, 10, 'OPEN', 'INDIVIDUAL', $4)`,
		eventID, festID, "daev-"+uuid.NewString()[:8], uClean)

	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, ticket_code) VALUES
		($1, $4, $5, 'REGISTERED', 'ATTENDEE', 10000, $8),
		($2, $4, $6, 'CANCELLED',  'ATTENDEE', 10000, $9),
		($3, $4, $7, 'WAITLISTED', 'ATTENDEE', 10000, $10)`,
		regActive, regRefund, regWaitlist, eventID, uActiveReg, uPendingRefund, uClean,
		"DA"+uuid.NewString()[:6], "DR"+uuid.NewString()[:6], "DW"+uuid.NewString()[:6])
	mustExec(`UPDATE event_registrations SET deleted_at = NOW() WHERE id = $1`, regRefund)
	mustExec(`INSERT INTO payments (id, registration_id, gateway, gateway_order_id, amount_paise, status, idempotency_key) VALUES ($1, $2, 'razorpay', $3, 10000, 'REFUND_PENDING', $4)`,
		payRefund, regRefund, "da_ord_"+uuid.NewString()[:8], "da-idem-"+uuid.NewString())

	doDelete := func(uid uuid.UUID) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodDelete, "/me", nil)
		req.Header.Set("X-Test-User", uid.String())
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

	// 1. Active REGISTERED registration blocks deletion without anonymizing user.
	regRec := doDelete(uActiveReg)
	if regRec.Code != http.StatusConflict || parseCode(regRec) != "ACTIVE_REGISTRATIONS" {
		t.Fatalf("expected 409 ACTIVE_REGISTRATIONS, got %d (%s)", regRec.Code, regRec.Body.String())
	}
	var fullName string
	if err := adminPool.QueryRow(ctx, `SELECT full_name FROM users WHERE id = $1`, uActiveReg).Scan(&fullName); err != nil {
		t.Fatalf("read blocked user: %v", err)
	}
	if fullName != "DA User" {
		t.Fatalf("blocked user must not be anonymized, got %q", fullName)
	}

	// 2. REFUND_PENDING payment blocks deletion without anonymizing user or deleting payment.
	refRec := doDelete(uPendingRefund)
	if refRec.Code != http.StatusConflict || parseCode(refRec) != "REFUND_PENDING" {
		t.Fatalf("expected 409 REFUND_PENDING, got %d (%s)", refRec.Code, refRec.Body.String())
	}
	var payStatus string
	if err := adminPool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, payRefund).Scan(&payStatus); err != nil {
		t.Fatalf("read pending refund payment: %v", err)
	}
	if payStatus != "REFUND_PENDING" {
		t.Fatalf("expected REFUND_PENDING preserved, got %q", payStatus)
	}

	// 3. Clean user with only WAITLISTED registration deletes successfully and cancels waitlisted reg.
	okRec := doDelete(uClean)
	if okRec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK for clean deletion, got %d (%s)", okRec.Code, okRec.Body.String())
	}
	var secVer1 int
	var deletedAt *time.Time
	if err := adminPool.QueryRow(ctx, `SELECT full_name, security_version, deleted_at FROM users WHERE id = $1`, uClean).Scan(&fullName, &secVer1, &deletedAt); err != nil {
		t.Fatalf("read deleted user: %v", err)
	}
	if fullName != "Deleted user" || deletedAt == nil {
		t.Fatalf("expected anonymized deleted user, got full_name=%q deleted_at=%v", fullName, deletedAt)
	}
	var wlStatus string
	if err := adminPool.QueryRow(ctx, `SELECT registration_status::text FROM event_registrations WHERE id = $1`, regWaitlist).Scan(&wlStatus); err != nil {
		t.Fatalf("read waitlisted reg: %v", err)
	}
	if wlStatus != "CANCELLED" {
		t.Fatalf("expected waitlisted reg CANCELLED, got %q", wlStatus)
	}

	// 4. Repeat deletion is idempotent and does not bump security_version again.
	dupRec := doDelete(uClean)
	if dupRec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK on repeat deletion, got %d (%s)", dupRec.Code, dupRec.Body.String())
	}
	var secVer2 int
	if err := adminPool.QueryRow(ctx, `SELECT security_version FROM users WHERE id = $1`, uClean).Scan(&secVer2); err != nil {
		t.Fatalf("reread deleted user: %v", err)
	}
	if secVer2 != secVer1 {
		t.Fatalf("expected security_version unchanged on repeat delete (%d vs %d)", secVer2, secVer1)
	}
}
