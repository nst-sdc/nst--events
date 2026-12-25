package payment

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
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
)

func TestRefundFailedWebhookAuditNotificationAndRegression(t *testing.T) {
	pool := openPaymentTestPool(t)
	ctx := context.Background()

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	whSecret := "whsec_refund_test"
	gw := NewRazorpayGateway("rzp_test_key", "rzp_test_secret", whSecret, "https://invalid.local")
	h := NewHandler(appPool, config.Config{PaymentsMode: "test"}, gw)
	r := chi.NewRouter()
	h.MountRoutes(r, func(next http.Handler) http.Handler { return next })

	userID := uuid.New()
	srcUserID := uuid.New()
	festID := uuid.New()
	eventID := uuid.New()
	regFailID := uuid.New()
	regOkID := uuid.New()
	payFailID := uuid.New()
	payOkID := uuid.New()
	orderFail := "order_fail_" + uuid.NewString()[:8]
	orderOk := "order_ok_" + uuid.NewString()[:8]
	gwPayFail := "pay_fail_" + uuid.NewString()[:8]
	gwPayOk := "pay_ok_" + uuid.NewString()[:8]
	gwRefFail := "rfnd_fail_" + uuid.NewString()[:8]
	gwRefOk := "rfnd_ok_" + uuid.NewString()[:8]

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = pool.Exec(cCtx, `DELETE FROM notification_jobs WHERE payload::text LIKE '%' || $1 || '%'`, payFailID.String())
		_, _ = pool.Exec(cCtx, `DELETE FROM notifications WHERE user_id = $1 AND metadata->>'paymentId' = $2`, srcUserID, payFailID.String())
		_, _ = pool.Exec(cCtx, `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%' OR payload::text LIKE '%' || $2 || '%'`, regFailID.String(), regOkID.String())
		_, _ = pool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_type = 'TEKRON_PAYMENT' AND entity_id IN ($1, $2)`, payFailID, payOkID)
		_, _ = pool.Exec(cCtx, `DELETE FROM payments WHERE id IN ($1, $2)`, payFailID, payOkID)
		_, _ = pool.Exec(cCtx, `DELETE FROM event_registrations WHERE id IN ($1, $2)`, regFailID, regOkID)
		_, _ = pool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = pool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, eventID)
		_, _ = pool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = pool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2)`, userID, srcUserID)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'Pay User', 'PARTICIPANT'), ($4, $5, $6, 'SRC Staff', 'PARTICIPANT')`,
		userID, "sub-"+userID.String()[:8], "rf-"+userID.String()[:8]+"@example.com",
		srcUserID, "sub-"+srcUserID.String()[:8], "rf-"+srcUserID.String()[:8]+"@example.com")
	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'Refund Fest', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, "rfest-"+uuid.NewString()[:8])
	mustExec(`INSERT INTO fest_members (id, fest_id, email, user_id, fest_role, department_id, active) VALUES (gen_random_uuid(), $1, $2, $3, 'SRC', NULL, true)`, festID, "rf-"+srcUserID.String()[:8]+"@example.com", srcUserID)
	mustExec(`INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, is_paid, price_paise, max_capacity, registration_state, registration_type, created_by) VALUES ($1, $2, $3, 'Refund Event', NOW()+INTERVAL '2 days', NOW()+INTERVAL '3 days', 'PUBLISHED', 'PUBLIC', 'COMPETITION', 'PUBLISHED', true, 50000, 10, 'OPEN', 'INDIVIDUAL', $4)`, eventID, festID, "rev-"+uuid.NewString()[:8], srcUserID)
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, ticket_code, deleted_at) VALUES ($1, $3, $4, 'CANCELLED', 'ATTENDEE', 50000, $5, NOW()), ($2, $3, $4, 'CANCELLED', 'ATTENDEE', 50000, $6, NOW())`,
		regFailID, regOkID, eventID, userID, "RF"+uuid.NewString()[:6], "RO"+uuid.NewString()[:6])
	mustExec(`INSERT INTO payments (id, registration_id, gateway, gateway_order_id, gateway_payment_id, gateway_refund_id, amount_paise, status, idempotency_key) VALUES
		($1, $3, 'razorpay', $5, $7, $9, 50000, 'REFUND_PENDING', $11),
		($2, $4, 'razorpay', $6, $8, $10, 50000, 'REFUND_PENDING', $12)`,
		payFailID, payOkID, regFailID, regOkID, orderFail, orderOk, gwPayFail, gwPayOk, gwRefFail, gwRefOk, "idem-"+payFailID.String(), "idem-"+payOkID.String())

	postWebhook := func(eventIDHeader string, payload map[string]any) *httptest.ResponseRecorder {
		raw, err := json.Marshal(payload)
		if err != nil {
			t.Fatalf("marshal webhook: %v", err)
		}
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/webhooks/payments", bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Razorpay-Signature", signTestHMAC(whSecret, raw))
		req.Header.Set("X-Razorpay-Event-Id", eventIDHeader)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	failBody := map[string]any{
		"event": "refund.failed",
		"payload": map[string]any{
			"refund": map[string]any{
				"entity": map[string]any{
					"id":         gwRefFail,
					"payment_id": gwPayFail,
					"amount":     50000,
					"status":     "failed",
				},
			},
		},
	}

	// 1. First refund.failed webhook records failure, audit log, and staff notification without retry job.
	rec1 := postWebhook("evt_rf_fail_1", failBody)
	if rec1.Code != http.StatusOK {
		t.Fatalf("refund.failed = %d: %s", rec1.Code, rec1.Body.String())
	}
	var status, refErr string
	if err := pool.QueryRow(ctx, `SELECT status::text, COALESCE(refund_error, '') FROM payments WHERE id = $1`, payFailID).Scan(&status, &refErr); err != nil {
		t.Fatalf("read failed payment: %v", err)
	}
	if status != "REFUND_PENDING" || refErr != refundFailedError {
		t.Fatalf("unexpected failed payment state: status=%q refund_error=%q", status, refErr)
	}

	var auditCount, notifCount, refundJobCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM audit_logs WHERE entity_type = 'TEKRON_PAYMENT' AND entity_id = $1 AND action = 'REFUND_FAILED'`, payFailID).Scan(&auditCount); err != nil {
		t.Fatalf("count audit: %v", err)
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND metadata->>'paymentId' = $2`, srcUserID, payFailID.String()).Scan(&notifCount); err != nil {
		t.Fatalf("count notifications: %v", err)
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM jobs WHERE kind = 'payment.refund' AND payload->>'paymentId' = $1`, payFailID.String()).Scan(&refundJobCount); err != nil {
		t.Fatalf("count refund jobs: %v", err)
	}
	if auditCount != 1 || notifCount != 1 || refundJobCount != 0 {
		t.Fatalf("expected audit=1 notif=1 jobs=0, got audit=%d notif=%d jobs=%d", auditCount, notifCount, refundJobCount)
	}

	// 2. Duplicate webhook delivery is idempotent.
	recDup := postWebhook("evt_rf_fail_1", failBody)
	if recDup.Code != http.StatusOK {
		t.Fatalf("duplicate refund.failed = %d: %s", recDup.Code, recDup.Body.String())
	}
	var dupResp struct {
		Duplicate bool `json:"duplicate"`
	}
	_ = json.Unmarshal(recDup.Body.Bytes(), &dupResp)
	if !dupResp.Duplicate {
		t.Fatalf("expected duplicate=true, got %s", recDup.Body.String())
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM audit_logs WHERE entity_type = 'TEKRON_PAYMENT' AND entity_id = $1 AND action = 'REFUND_FAILED'`, payFailID).Scan(&auditCount); err != nil {
		t.Fatalf("recount audit: %v", err)
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND metadata->>'paymentId' = $2`, srcUserID, payFailID.String()).Scan(&notifCount); err != nil {
		t.Fatalf("recount notifications: %v", err)
	}
	if auditCount != 1 || notifCount != 1 {
		t.Fatalf("duplicate delivery created extra rows: audit=%d notif=%d", auditCount, notifCount)
	}

	// 3. Delayed refund.processed after refund.failed must NOT mark the payment REFUNDED.
	lateProcessed := postWebhook("evt_rf_late_ok", map[string]any{
		"event": "refund.processed",
		"payload": map[string]any{
			"refund": map[string]any{
				"entity": map[string]any{
					"id":         gwRefFail,
					"payment_id": gwPayFail,
					"amount":     50000,
					"status":     "processed",
				},
			},
		},
	})
	if lateProcessed.Code != http.StatusOK {
		t.Fatalf("late refund.processed = %d: %s", lateProcessed.Code, lateProcessed.Body.String())
	}
	if err := pool.QueryRow(ctx, `SELECT status::text, COALESCE(refund_error, '') FROM payments WHERE id = $1`, payFailID).Scan(&status, &refErr); err != nil {
		t.Fatalf("reread failed payment: %v", err)
	}
	if status != "REFUND_PENDING" || refErr != refundFailedError {
		t.Fatalf("failed refund must not become REFUNDED: status=%q refund_error=%q", status, refErr)
	}

	// 4. Regression: normal refund.processed still transitions REFUND_PENDING -> REFUNDED.
	okRec := postWebhook("evt_rf_ok_1", map[string]any{
		"event": "refund.processed",
		"payload": map[string]any{
			"refund": map[string]any{
				"entity": map[string]any{
					"id":         gwRefOk,
					"payment_id": gwPayOk,
					"amount":     50000,
					"status":     "processed",
				},
			},
		},
	})
	if okRec.Code != http.StatusOK {
		t.Fatalf("normal refund.processed = %d: %s", okRec.Code, okRec.Body.String())
	}
	if err := pool.QueryRow(ctx, `SELECT status::text, COALESCE(refund_error, '') FROM payments WHERE id = $1`, payOkID).Scan(&status, &refErr); err != nil {
		t.Fatalf("read ok payment: %v", err)
	}
	if status != "REFUNDED" || refErr != "" {
		t.Fatalf("expected REFUNDED with empty refund_error, got status=%q refund_error=%q", status, refErr)
	}
}
