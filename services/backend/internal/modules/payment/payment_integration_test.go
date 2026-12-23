package payment

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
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
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func signTestHMAC(secret string, payload []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write(payload)
	return hex.EncodeToString(mac.Sum(nil))
}

func TestRazorpayGatewayAdapter(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, pass, ok := r.BasicAuth()
		if !ok || user != "rzp_test_key" || pass != "rzp_test_secret" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/orders":
			_, _ = w.Write([]byte(`{"id":"order_RZP123","amount":25000,"currency":"INR","status":"created"}`))
		case r.Method == http.MethodGet && r.URL.Path == "/payments/pay_RZP456":
			_, _ = w.Write([]byte(`{"id":"pay_RZP456","order_id":"order_RZP123","amount":25000,"currency":"INR","status":"captured"}`))
		case r.Method == http.MethodPost && r.URL.Path == "/payments/pay_RZP456/refund":
			_, _ = w.Write([]byte(`{"id":"rfnd_RZP789","payment_id":"pay_RZP456","amount":25000,"status":"processed"}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	gw := NewRazorpayGateway("rzp_test_key", "rzp_test_secret", "whsec_test", srv.URL)
	if gw.Name() != "razorpay" {
		t.Fatalf("expected razorpay name, got %s", gw.Name())
	}

	order, err := gw.CreateOrder(context.Background(), OrderRequest{
		RegistrationID: uuid.New(),
		AmountPaise:    25000,
		Currency:       "INR",
		Receipt:        "rcpt_1",
	})
	if err != nil || order.GatewayOrderID != "order_RZP123" {
		t.Fatalf("CreateOrder failed: %v (%+v)", err, order)
	}

	sig := signTestHMAC("rzp_test_secret", []byte("order_RZP123|pay_RZP456"))
	if err := gw.VerifyCheckoutSignature("order_RZP123", "pay_RZP456", sig); err != nil {
		t.Fatalf("VerifyCheckoutSignature failed: %v", err)
	}
	if err := gw.VerifyCheckoutSignature("order_RZP123", "pay_RZP456", "bad"); err == nil {
		t.Fatal("expected invalid checkout signature to fail")
	}

	rawWH := []byte(`{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_RZP456","order_id":"order_RZP123","amount":25000,"currency":"INR","status":"captured"}}}}`)
	whSig := signTestHMAC("whsec_test", rawWH)
	ev, err := gw.ParseWebhook(rawWH, whSig)
	if err != nil || ev.EventType != "payment.captured" || ev.GatewayOrderID != "order_RZP123" {
		t.Fatalf("ParseWebhook failed: %v (%+v)", err, ev)
	}
	if _, err := gw.ParseWebhook(rawWH, "invalid"); err == nil {
		t.Fatal("expected invalid webhook signature to fail")
	}

	st, err := gw.FetchPayment(context.Background(), "pay_RZP456")
	if err != nil || st.Status != "PAID" || st.AmountPaise != 25000 {
		t.Fatalf("FetchPayment failed: %v (%+v)", err, st)
	}

	rfndID, err := gw.Refund(context.Background(), "pay_RZP456", 25000, "idem-1")
	if err != nil || rfndID != "rfnd_RZP789" {
		t.Fatalf("Refund failed: %v (%s)", err, rfndID)
	}
}

func openPaymentTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	// Fixture setup uses the direct pool. Requests always use the runtime role.
	dbURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	if dbURL == "" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping payment DB integration test")
	}
	cfg, err := pgxpool.ParseConfig(database.SanitizeDatabaseURL(dbURL))
	if err != nil {
		t.Fatalf("parse db config: %v", err)
	}
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatalf("connect db: %v", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		t.Skipf("postgres unreachable (%v); skipping payment DB integration test", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func withAuthUser(r *http.Request, userID uuid.UUID, _ string) *http.Request {
	return r.WithContext(middleware.WithAuthenticatedUserID(r.Context(), userID))
}

func TestPaymentLifecycleIdempotencyWebhookAndLatePayment(t *testing.T) {
	pool := openPaymentTestPool(t)
	ctx := context.Background()

	userID := uuid.New()
	srcUserID := uuid.New()
	otherUserID := uuid.New()
	festID := uuid.New()
	eventID := uuid.New()
	regID := uuid.New()
	lateRegID := uuid.New()

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = pool.Exec(cCtx, `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%' OR payload::text LIKE '%' || $2 || '%'`, regID.String(), lateRegID.String())
		_, _ = pool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_type = 'payment' AND entity_id IN (SELECT id FROM payments WHERE registration_id IN ($1, $2))`, regID, lateRegID)
		_, _ = pool.Exec(cCtx, `DELETE FROM payment_webhook_events WHERE event_id LIKE 'evt_test_%'`)
		_, _ = pool.Exec(cCtx, `DELETE FROM payments WHERE registration_id IN ($1, $2)`, regID, lateRegID)
		_, _ = pool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id = $1`, eventID)
		_, _ = pool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = pool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, eventID)
		_, _ = pool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = pool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2, $3)`, userID, srcUserID, otherUserID)
	})

	for _, u := range []struct {
		id   uuid.UUID
		name string
		role string
	}{
		{userID, "Participant One", "PARTICIPANT"},
		{srcUserID, "SRC Lead", "PARTICIPANT"},
		{otherUserID, "Late User", "PARTICIPANT"},
	} {
		if _, err := pool.Exec(ctx, `
			INSERT INTO users (id, google_sub, email, full_name, global_role)
			VALUES ($1, $2, $3, $4, $5::"GlobalRole")
		`, u.id, "sub-"+u.id.String()[:8], "pay-"+u.id.String()[:8]+"@example.com", u.name, u.role); err != nil {
			t.Fatalf("insert user: %v", err)
		}
	}

	if _, err := pool.Exec(ctx, `
		INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status)
		VALUES ($1, $2, 'Payment Fest', NOW(), NOW() + INTERVAL '4 days', 'Campus', 'PUBLISHED')
	`, festID, "payfest-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("insert fest: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO fest_members (id, fest_id, email, user_id, fest_role, department_id, active)
		VALUES (gen_random_uuid(), $1, $2, $3, 'SRC', NULL, true)
	`, festID, "pay-"+srcUserID.String()[:8]+"@example.com", srcUserID); err != nil {
		t.Fatalf("insert SRC member: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, is_paid, price_paise, max_capacity, waitlist_enabled, registration_state, registration_type, created_by)
		VALUES ($1, $2, $3, 'Paid Event', NOW() + INTERVAL '2 days', NOW() + INTERVAL '3 days', 'PUBLISHED','PUBLIC','COMPETITION', 'PUBLISHED', true, 50000, 1, true, 'OPEN', 'INDIVIDUAL', $4)
	`, eventID, festID, "paid-"+uuid.NewString()[:8], srcUserID); err != nil {
		t.Fatalf("insert event: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, hold_expires_at, ticket_code, ticket_secret)
		VALUES ($1, $2, $3, 'PENDING_PAYMENT', 'ATTENDEE', 50000, NOW() + INTERVAL '10 minutes', $4, 'sec1')
	`, regID, eventID, userID, "P"+uuid.NewString()[:7]); err != nil {
		t.Fatalf("insert reg: %v", err)
	}

	// 1. PAYMENTS_MODE=off must reject order creation.
	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()
	passAuth := func(next http.Handler) http.Handler { return next }
	offHandler := NewHandler(appPool, config.Config{PaymentsMode: "off"}, nil)
	offRouter := chi.NewRouter()
	offRouter.Route("/v1", func(sub chi.Router) { offHandler.MountRoutes(sub, passAuth) })
	req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/registrations/"+regID.String()+"/payments", nil)
	req.Header.Set("Idempotency-Key", "k-off-1")
	req = withAuthUser(req, userID, "PARTICIPANT")
	rec := httptest.NewRecorder()
	offRouter.ServeHTTP(rec, req)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 when payments off, got %d (%s)", rec.Code, rec.Body.String())
	}

	// 2. Test mode with FakeGateway.
	h := NewHandler(appPool, config.Config{
		PaymentsMode:          "test",
		RazorpayWebhookSecret: "whsec_local_test",
	}, FakeGateway{WebhookSecret: "whsec_local_test"})
	r := chi.NewRouter()
	r.Route("/v1", func(sub chi.Router) { h.MountRoutes(sub, passAuth) })

	// Missing Idempotency-Key -> 400.
	reqNoKey := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/registrations/"+regID.String()+"/payments", nil)
	reqNoKey = withAuthUser(reqNoKey, userID, "PARTICIPANT")
	recNoKey := httptest.NewRecorder()
	r.ServeHTTP(recNoKey, reqNoKey)
	if recNoKey.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for missing Idempotency-Key, got %d", recNoKey.Code)
	}

	// Create order + idempotent replay.
	var createdPaymentID, createdOrderID string
	for i := 0; i < 2; i++ {
		reqCreate := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/registrations/"+regID.String()+"/payments", nil)
		reqCreate.Header.Set("Idempotency-Key", "idem-create-1")
		reqCreate = withAuthUser(reqCreate, userID, "PARTICIPANT")
		recCreate := httptest.NewRecorder()
		r.ServeHTTP(recCreate, reqCreate)
		if (i == 0 && recCreate.Code != http.StatusCreated) || (i == 1 && recCreate.Code != http.StatusOK) {
			t.Fatalf("attempt %d unexpected status %d: %s", i, recCreate.Code, recCreate.Body.String())
		}
		var body struct {
			Payment struct {
				ID string `json:"id"`
			} `json:"payment"`
			Order struct {
				GatewayOrderID string `json:"gatewayOrderId"`
			} `json:"order"`
		}
		_ = json.Unmarshal(recCreate.Body.Bytes(), &body)
		if i == 0 {
			createdPaymentID = body.Payment.ID
			createdOrderID = body.Order.GatewayOrderID
		} else if body.Payment.ID != createdPaymentID || body.Order.GatewayOrderID != createdOrderID {
			t.Fatalf("idempotent replay returned different order")
		}
	}

	// Confirm payment -> registration becomes REGISTERED.
	confirmSig := signTestHMAC("whsec_local_test", []byte(createdOrderID+"|fake_pay_ok"))
	confirmBody := []byte(`{"gatewayPaymentId":"fake_pay_ok","signature":"` + confirmSig + `"}`)
	reqConfirm := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/payments/"+createdPaymentID+"/confirm", bytes.NewReader(confirmBody))
	reqConfirm = withAuthUser(reqConfirm, userID, "PARTICIPANT")
	recConfirm := httptest.NewRecorder()
	r.ServeHTTP(recConfirm, reqConfirm)
	if recConfirm.Code != http.StatusOK {
		t.Fatalf("confirm failed: %d %s", recConfirm.Code, recConfirm.Body.String())
	}

	var regStatus string
	if err := pool.QueryRow(ctx, `SELECT registration_status::text FROM event_registrations WHERE id = $1`, regID).Scan(&regStatus); err != nil {
		t.Fatalf("query reg status: %v", err)
	}
	if regStatus != "REGISTERED" {
		t.Fatalf("expected REGISTERED after confirm, got %s", regStatus)
	}

	// Webhook: bad signature rejected, monotonic regression rejected, duplicate deduplicated.
	failWH := []byte(`{"event_id":"evt_test_fail_1","event_type":"payment.failed","gateway_order_id":"` + createdOrderID + `","gateway_payment_id":"fake_pay_ok","amount_paise":50000,"currency":"INR"}`)
	reqBadWH := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/webhooks/payments", bytes.NewReader(failWH))
	reqBadWH.Header.Set("X-Razorpay-Signature", "deadbeef")
	recBadWH := httptest.NewRecorder()
	r.ServeHTTP(recBadWH, reqBadWH)
	if recBadWH.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on invalid webhook signature, got %d", recBadWH.Code)
	}

	reqFailWH := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/webhooks/payments", bytes.NewReader(failWH))
	reqFailWH.Header.Set("X-Razorpay-Signature", signTestHMAC("whsec_local_test", failWH))
	recFailWH := httptest.NewRecorder()
	r.ServeHTTP(recFailWH, reqFailWH)
	if recFailWH.Code != http.StatusOK {
		t.Fatalf("expected 200 on monotonic webhook ignore, got %d", recFailWH.Code)
	}
	var payStatus string
	_ = pool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, createdPaymentID).Scan(&payStatus)
	if payStatus != "PAID" {
		t.Fatalf("monotonic check failed: PAID reverted to %s", payStatus)
	}

	// Duplicate webhook must return duplicate: true.
	reqDupWH := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/webhooks/payments", bytes.NewReader(failWH))
	reqDupWH.Header.Set("X-Razorpay-Signature", signTestHMAC("whsec_local_test", failWH))
	recDupWH := httptest.NewRecorder()
	r.ServeHTTP(recDupWH, reqDupWH)
	if !strings.Contains(recDupWH.Body.String(), `"duplicate":true`) {
		t.Fatalf("expected duplicate:true on repeat webhook, got %s", recDupWH.Body.String())
	}

	// 3. Late payment after hold expiry when event is FULL (max_capacity=1, already taken by userID) -> REFUND_PENDING!
	if _, err := pool.Exec(ctx, `
		INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, hold_expires_at, ticket_code, ticket_secret)
		VALUES ($1, $2, $3, 'EXPIRED', 'ATTENDEE', 50000, NOW() - INTERVAL '5 minutes', $4, 'sec2')
	`, lateRegID, eventID, otherUserID, "L"+uuid.NewString()[:7]); err != nil {
		t.Fatalf("insert late reg: %v", err)
	}
	latePayID := uuid.New()
	lateOrderID := "fake_order_late_" + uuid.NewString()[:8]
	if _, err := pool.Exec(ctx, `
		INSERT INTO payments (id, registration_id, gateway, gateway_order_id, amount_paise, is_test, status, idempotency_key)
		VALUES ($1, $2, 'fake', $3, 50000, true, 'CREATED', $4)
	`, latePayID, lateRegID, lateOrderID, "idem-late-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("insert late payment: %v", err)
	}
	lateWH := []byte(`{"event_id":"evt_test_late_1","event_type":"payment.captured","gateway_order_id":"` + lateOrderID + `","gateway_payment_id":"pay_late_1","amount_paise":50000,"currency":"INR"}`)
	reqLateWH := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/webhooks/payments", bytes.NewReader(lateWH))
	reqLateWH.Header.Set("X-Razorpay-Signature", signTestHMAC("whsec_local_test", lateWH))
	recLateWH := httptest.NewRecorder()
	r.ServeHTTP(recLateWH, reqLateWH)
	if recLateWH.Code != http.StatusOK {
		t.Fatalf("late webhook failed: %d %s", recLateWH.Code, recLateWH.Body.String())
	}
	var latePayStatus string
	_ = pool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, latePayID).Scan(&latePayStatus)
	if latePayStatus != "REFUND_PENDING" {
		t.Fatalf("expected REFUND_PENDING for late payment on full event, got %s", latePayStatus)
	}

	// 4. Staff refund & listing: organizer roles are read-only.
	reqNonSRC := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/staff/payments/"+createdPaymentID+"/refund", bytes.NewReader([]byte(`{"reason":"test"}`)))
	reqNonSRC = withAuthUser(reqNonSRC, userID, "PARTICIPANT")
	recNonSRC := httptest.NewRecorder()
	r.ServeHTTP(recNonSRC, reqNonSRC)
	if recNonSRC.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-SRC refund, got %d", recNonSRC.Code)
	}

	reqSRC := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/staff/payments/"+createdPaymentID+"/refund", bytes.NewReader([]byte(`{"reason":"SRC approved"}`)))
	reqSRC = withAuthUser(reqSRC, srcUserID, "PARTICIPANT")
	recSRC := httptest.NewRecorder()
	r.ServeHTTP(recSRC, reqSRC)
	if recSRC.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for SRC refund, got %d (%s)", recSRC.Code, recSRC.Body.String())
	}

	reqList := httptest.NewRequestWithContext(ctx, http.MethodGet, "/v1/staff/payments?eventId="+eventID.String(), nil)
	reqList = withAuthUser(reqList, srcUserID, "PARTICIPANT")
	recList := httptest.NewRecorder()
	r.ServeHTTP(recList, reqList)
	if recList.Code != http.StatusOK || !strings.Contains(recList.Body.String(), createdOrderID) {
		t.Fatalf("staff payments list failed: %d %s", recList.Code, recList.Body.String())
	}
}
