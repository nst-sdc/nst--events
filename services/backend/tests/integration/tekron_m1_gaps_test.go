package integration

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/auth"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/mailer"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/payment"
	"github.com/nst-sdc/nst--events/services/backend/internal/worker"
)

type mismatchGateway struct {
	payment.FakeGateway
	fetchedAmount   int64
	checkUnlocked   func()
	orderCalls      *int
	afterAcceptance func()
}

func (g mismatchGateway) CreateOrder(ctx context.Context, req payment.OrderRequest) (payment.OrderResponse, error) {
	g.checkUnlocked()
	*g.orderCalls++
	order, err := g.FakeGateway.CreateOrder(ctx, req)
	if err != nil {
		return order, err
	}
	if g.afterAcceptance != nil {
		g.afterAcceptance()
		return order, nil
	}
	if *g.orderCalls == 1 {
		return payment.OrderResponse{}, context.DeadlineExceeded
	}
	return order, nil
}

func (g mismatchGateway) FetchPayment(_ context.Context, gatewayPaymentID string) (payment.GatewayPaymentStatus, error) {
	g.checkUnlocked()
	return payment.GatewayPaymentStatus{
		GatewayPaymentID: gatewayPaymentID,
		Status:           "PAID",
		AmountPaise:      g.fetchedAmount,
		Currency:         "INR",
	}, nil
}

type fakeGoogleAuth struct {
	user auth.VerifiedGoogleUser
}

func (f fakeGoogleAuth) AuthCodeURL(_, _ string) string { return "" }

func (f fakeGoogleAuth) ExchangeCodeForIDToken(_ context.Context, _ string) (string, error) {
	return "fake-id-token", nil
}

func (f fakeGoogleAuth) VerifyIDToken(_ context.Context, _, _ string) (auth.VerifiedGoogleUser, error) {
	return f.user, nil
}

type alwaysFailMailer struct{}

func (alwaysFailMailer) Send(_ context.Context, _ mailer.EmailMessage) (string, error) {
	return "", errors.New("ses throttle")
}

func signFake(secret, data string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(data))
	return hex.EncodeToString(mac.Sum(nil))
}

func TestTekronM1PaymentMismatchLateRefundWebhookAndOAuth(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	workerPool := openPoolForEnv(t, "WORKER_DATABASE_URL", pgx.QueryExecModeExec)
	ctx := context.Background()
	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	const secret = "m1-gap-webhook-secret"
	festID, deptID, eventID := uuid.New(), uuid.New(), uuid.New()
	uMismatch, uCancel, uExpired, uDashRefund, uFiller := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	uCrash, regCrash := uuid.New(), uuid.New()
	allBuyers := []uuid.UUID{uCrash, uMismatch, uCancel, uExpired, uDashRefund, uFiller}
	outsiderEmail := "m1-outsider-" + uuid.NewString()[:8] + "@adypu.edu.in"

	regMismatch, regCancel, regExpired, regDashRefund, regFiller := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	payMismatch, payCancel, payExpired, payDashRefund := uuid.New(), uuid.New(), uuid.New(), uuid.New()

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE email = $1)`, outsiderEmail)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM email_deliveries WHERE event_id = $1`, eventID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%' OR payload::text LIKE '%' || $2 || '%' OR payload::text LIKE '%' || $3 || '%' OR payload::text LIKE '%' || $4 || '%'`,
			payMismatch.String(), payCancel.String(), payExpired.String(), payDashRefund.String())
		_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_id IN ($1,$2,$3,$4)`, payMismatch, payCancel, payExpired, payDashRefund)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM payments WHERE id IN ($1,$2,$3,$4)`, payMismatch, payCancel, payExpired, payDashRefund)
		if _, err := adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE id IN ($1,$2,$3,$4,$5,$6)`, regMismatch, regCancel, regExpired, regDashRefund, regFiller, regCrash); err != nil {
			t.Errorf("clean registrations: %v", err)
		}
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, eventID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM departments WHERE id = $1`, deptID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1) OR email = $2`, allBuyers, outsiderEmail)
	})

	for _, u := range allBuyers {
		if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1,$2,$3,'M1 Buyer','PARTICIPANT')`,
			u, "sub-m1g-"+u.String()[:8], "m1g-"+u.String()[:8]+"@example.com"); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1,$2,'M1 Gap Fest',NOW(),NOW()+INTERVAL '3 days','Campus','PUBLISHED')`,
		festID, "m1g-fest-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO departments (id, fest_id, name, slug) VALUES ($1,$2,'Ops','ops')`, deptID, festID); err != nil {
		t.Fatalf("seed dept: %v", err)
	}
	// max_capacity = 1, filled by regFiller so regExpired has NO seat available.
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO events (id, title, slug, start_time, end_time, event_type, state, visibility, max_capacity, fest_id, department_id, created_by, updated_at)
		VALUES ($1,'M1 Gap Event',$2,NOW()+INTERVAL '1 day',NOW()+INTERVAL '2 days','WORKSHOP','PUBLISHED','PUBLIC',1,$3,$4,$5,NOW())
	`, eventID, "m1g-ev-"+uuid.NewString()[:6], festID, deptID, uFiller); err != nil {
		t.Fatalf("seed event: %v", err)
	}

	seedReg := func(id, uid uuid.UUID, status string) {
		if _, err := adminPool.Exec(ctx, `
			INSERT INTO event_registrations (id, event_id, user_id, registration_status)
			VALUES ($1,$2,$3,$4::"RegistrationStatus")
		`, id, eventID, uid, status); err != nil {
			t.Fatalf("seed reg %s: %v", status, err)
		}
	}
	seedReg(regFiller, uFiller, "REGISTERED")
	seedReg(regCrash, uCrash, "PENDING_PAYMENT")
	seedReg(regMismatch, uMismatch, "PENDING_PAYMENT")
	seedReg(regCancel, uCancel, "CANCELLED")
	seedReg(regExpired, uExpired, "EXPIRED")
	seedReg(regDashRefund, uDashRefund, "PENDING_PAYMENT")

	seedPay := func(id, regID uuid.UUID, orderID, status string, amt int64, gwPayID string) {
		if _, err := adminPool.Exec(ctx, `
			INSERT INTO payments (id, registration_id, gateway, gateway_order_id, gateway_payment_id, amount_paise, is_test, status, idempotency_key)
			VALUES ($1,$2,'fake',$3,NULLIF($4,''),$5,true,$6::"PaymentStatus",$7)
		`, id, regID, orderID, gwPayID, amt, status, "idem-m1g-"+uuid.NewString()[:8]); err != nil {
			t.Fatalf("seed pay %s: %v", status, err)
		}
	}
	seedPay(payMismatch, regMismatch, "ord_mm", "CREATED", 50000, "")
	seedPay(payCancel, regCancel, "ord_cancel", "CREATED", 50000, "")
	seedPay(payExpired, regExpired, "ord_exp", "CREATED", 50000, "")
	seedPay(payDashRefund, regDashRefund, "ord_dash", "CREATED", 50000, "")

	cfg := config.Config{PaymentsMode: "test", PaymentWebhookSecret: secret}
	calls := 0
	checkUnlocked := func() {
		if _, err := adminPool.Exec(ctx, "SELECT id FROM event_registrations WHERE id=$1 FOR UPDATE NOWAIT", regMismatch); err != nil {
			t.Errorf("gateway called with registration locked: %v", err)
		}
	}
	gw := mismatchGateway{checkUnlocked: checkUnlocked, orderCalls: &calls, FakeGateway: payment.FakeGateway{WebhookSecret: secret}, fetchedAmount: 100} // wrong amount!
	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	r.Route("/v1", func(sub chi.Router) {
		payment.NewHandler(appPool, cfg, gw).MountRoutes(sub, passAuth)
	})

	if _, err := adminPool.Exec(ctx, "UPDATE event_registrations SET price_quoted_paise=50000 WHERE id IN ($1,$2)", regMismatch, regCrash); err != nil {
		t.Fatal(err)
	}
	key := uuid.NewString()
	for i := 0; i < 2; i++ {
		req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/registrations/"+regMismatch.String()+"/payments", nil)
		req.Header.Set("Idempotency-Key", key)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req.WithContext(middleware.WithAuthenticatedUserID(ctx, uMismatch)))
		if rec.Code < 400 || (i == 1 && rec.Code != 409) {
			t.Errorf("unexpected uncertain order response %d", rec.Code)
		}
	}
	if calls != 1 {
		t.Errorf("gateway received %d attempts for an uncertain order", calls)
	}
	// Lose the request context after provider acceptance, before the second transaction.
	crashCtx, stop := context.WithCancel(ctx)
	defer stop()
	gw.afterAcceptance = stop
	crashRouter := chi.NewRouter()
	crashRouter.Route("/v1", func(sub chi.Router) {
		payment.NewHandler(appPool, cfg, gw).MountRoutes(sub, passAuth)
	})
	for i, requestCtx := range []context.Context{crashCtx, ctx} {
		req := httptest.NewRequestWithContext(middleware.WithAuthenticatedUserID(requestCtx, uCrash), http.MethodPost, "/v1/registrations/"+regCrash.String()+"/payments", nil)
		req.Header.Set("Idempotency-Key", uuid.NewString())
		rec := httptest.NewRecorder()
		crashRouter.ServeHTTP(rec, req)
		if rec.Code < 400 || (i == 1 && rec.Code != 409) {
			t.Fatalf("interrupted order attempt %d: %d", i, rec.Code)
		}
	}
	var reserved bool
	if err := adminPool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM payment_order_reservations WHERE registration_id=$1)
        AND NOT EXISTS(SELECT 1 FROM payments WHERE registration_id=$1)`, regCrash).Scan(&reserved); err != nil || !reserved || calls != 2 {
		t.Fatalf("interrupted order not held: reserved=%t total calls=%d err=%v", reserved, calls, err)
	}

	// 1. MISMATCH persists in DB after 409 response.
	sigMM := signFake(secret, "ord_mm|pay_mm_1")
	req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/payments/"+payMismatch.String()+"/confirm",
		bytes.NewBufferString(`{"gatewayPaymentId":"pay_mm_1","signature":"`+sigMM+`"}`))
	req.Header.Set("Content-Type", "application/json")
	req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, uMismatch))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 PAYMENT_MISMATCH, got %d %s", rec.Code, rec.Body.String())
	}
	var mmStatus string
	if err := adminPool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, payMismatch).Scan(&mmStatus); err != nil || mmStatus != "MISMATCH" {
		t.Fatalf("expected persisted MISMATCH status, got %q (err=%v)", mmStatus, err)
	}

	sendWebhook := func(body string) *httptest.ResponseRecorder {
		wReq := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/webhooks/payments", bytes.NewBufferString(body))
		wReq.Header.Set("Content-Type", "application/json")
		wReq.Header.Set("X-Gateway-Signature", signFake(secret, body))
		wRec := httptest.NewRecorder()
		r.ServeHTTP(wRec, wReq)
		return wRec
	}

	// 2. Late payment webhook on CANCELLED registration -> REFUND_PENDING + exactly 1 refund job (dup webhook idempotent).
	cancelWH := `{"event_id":"evt_cancel_1","event_type":"payment.captured","gateway_order_id":"ord_cancel","gateway_payment_id":"pay_c_1","amount_paise":50000}`
	const burst = 8
	codes := make(chan int, burst)
	start := make(chan struct{})
	for range burst {
		go func() { <-start; codes <- sendWebhook(cancelWH).Code }()
	}
	close(start)
	for range burst {
		if code := <-codes; code != http.StatusOK {
			t.Errorf("concurrent duplicate webhook: %d", code)
		}
	}
	var cancelStatus string
	var cancelJobs int
	_ = adminPool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, payCancel).Scan(&cancelStatus)
	_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM jobs WHERE kind = 'payment.refund' AND payload::text LIKE '%' || $1 || '%'`, payCancel.String()).Scan(&cancelJobs)
	if cancelStatus != "REFUND_PENDING" || cancelJobs != 1 {
		t.Fatalf("CANCELLED late payment expected REFUND_PENDING & 1 refund job, got status=%q jobs=%d", cancelStatus, cancelJobs)
	}

	// 3. Late payment webhook on EXPIRED registration (capacity full) -> REFUND_PENDING + 1 refund job.
	expWH := `{"event_id":"evt_exp_1","event_type":"payment.captured","gateway_order_id":"ord_exp","gateway_payment_id":"pay_e_1","amount_paise":50000}`
	if wr := sendWebhook(expWH); wr.Code != http.StatusOK {
		t.Fatalf("expired webhook expected 200, got %d %s", wr.Code, wr.Body.String())
	}
	var expStatus string
	var expJobs int
	_ = adminPool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, payExpired).Scan(&expStatus)
	_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM jobs WHERE kind = 'payment.refund' AND payload::text LIKE '%' || $1 || '%'`, payExpired.String()).Scan(&expJobs)
	if expStatus != "REFUND_PENDING" || expJobs != 1 {
		t.Fatalf("EXPIRED late payment expected REFUND_PENDING & 1 refund job, got status=%q jobs=%d", expStatus, expJobs)
	}

	// Even with spare seats, do not reinstate an expired hold or charge twice.
	if _, err := adminPool.Exec(ctx, "UPDATE events SET max_capacity=50 WHERE id=$1", eventID); err != nil {
		t.Fatal(err)
	}
	if _, err := adminPool.Exec(ctx, "UPDATE event_registrations SET hold_expires_at=now()-interval '1 second' WHERE id=$1", regMismatch); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		reg   uuid.UUID
		state string
	}{{regExpired, "EXPIRED"}, {regMismatch, "PENDING_PAYMENT"}, {regFiller, "REGISTERED"}} {
		id := uuid.New()
		seedPay(id, tc.reg, id.String(), "CREATED", 50000, "")
		t.Cleanup(func() {
			for _, stmt := range []string{"DELETE FROM jobs WHERE payload->>'paymentId'=$1", "DELETE FROM audit_logs WHERE entity_id=$1::uuid", "DELETE FROM payments WHERE id=$1::uuid"} {
				if _, err := adminPool.Exec(ctx, stmt, id.String()); err != nil {
					t.Error(err)
				}
			}
		})
		body := fmt.Sprintf(`{"event_id":"%[1]s","event_type":"payment.captured","gateway_order_id":"%[1]s","gateway_payment_id":"pay_%[1]s","amount_paise":50000}`, id)
		if wr := sendWebhook(body); wr.Code != http.StatusOK {
			t.Fatalf("additional capture: %d", wr.Code)
		}
		var ps, rs string
		if err := adminPool.QueryRow(ctx, `SELECT p.status::text,r.registration_status::text FROM payments p JOIN event_registrations r ON r.id=p.registration_id WHERE p.id=$1`, id).Scan(&ps, &rs); err != nil {
			t.Fatal(err)
		}
		if ps != "REFUND_PENDING" || rs != tc.state {
			t.Fatalf("%s: unexpected %s / %s", tc.state, ps, rs)
		}
	}

	// Capture arrives before the browser returns. Replaying it and confirming
	// on the client must preserve both the booking and the original mail jobs.
	capture := `{"event_id":"evt_capture_dash","event_type":"payment.captured","gateway_order_id":"ord_dash","gateway_payment_id":"pay_dash_1","amount_paise":50000}`
	for range 2 {
		if got := sendWebhook(capture).Code; got != http.StatusOK {
			t.Fatalf("webhook-first capture status %d", got)
		}
	}
	confirm := httptest.NewRequestWithContext(middleware.WithAuthenticatedUserID(ctx, uDashRefund), http.MethodPost,
		"/v1/payments/"+payDashRefund.String()+"/confirm",
		strings.NewReader(`{"gatewayPaymentId":"pay_dash_1","signature":"`+signFake(secret, "ord_dash|pay_dash_1")+`"}`))
	confirm.Header.Set("Content-Type", "application/json")
	confirmed := httptest.NewRecorder()
	r.ServeHTTP(confirmed, confirm)
	var once bool
	if err := adminPool.QueryRow(ctx, `SELECT count(*)=2 AND count(distinct payload->>'category')=2
	    AND EXISTS(SELECT 1 FROM event_registrations WHERE id=$2 AND registration_status='REGISTERED')
	    FROM jobs WHERE kind='email.send' AND payload->>'paymentId'=$1
	    AND payload->>'category' IN ('PAYMENT_RECEIPT','BOOKING_CONFIRMED')`, payDashRefund.String(), regDashRefund).Scan(&once); err != nil || !once || confirmed.Code != http.StatusOK {
		t.Fatalf("webhook-first confirmation status=%d unique notices=%t err=%v", confirmed.Code, once, err)
	}

	// 4. Dashboard-initiated refund.processed webhook transitions PAID -> REFUNDED.
	refWH := `{"event_id":"evt_ref_dash_1","event_type":"refund.processed","gateway_order_id":"ord_dash","gateway_payment_id":"pay_dash_1","gateway_refund_id":"rfnd_dash_1","amount_paise":50000}`
	checkWebhookReuse(ctx, t, adminPool, workerPool, payDashRefund, uMismatch, `{"event_id":"rollback","event_type":"refund.processed","gateway_order_id":"ord_dash","gateway_payment_id":"pay_dash_1","gateway_refund_id":"rfnd_dash_1","amount_paise":1}`, http.StatusConflict)
	if _, err := adminPool.Exec(ctx, `UPDATE payments SET gateway_refund_id='rfnd_dash_1' WHERE id=$1`, payDashRefund); err != nil {
		t.Fatal(err)
	}
	if got := sendWebhook(strings.Replace(refWH, "rfnd_dash_1", "wrong_receipt", 1)).Code; got != http.StatusConflict {
		t.Fatalf("wrong receipt returned %d", got)
	}
	checkWebhookReuse(ctx, t, adminPool, workerPool, payDashRefund, uMismatch, refWH, http.StatusOK)
	var dashStatus string
	_ = adminPool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, payDashRefund).Scan(&dashStatus)
	if dashStatus != "REFUNDED" {
		t.Fatalf("dashboard refund webhook expected PAID -> REFUNDED, got %q", dashStatus)
	}

	// 5. OpenGoogleSignIn=true login followed by RefreshTokens succeeds for non-whitelisted @adypu.edu.in.
	jwtSvc, err := auth.NewJWTService("m1-gap-jwt-secret-min-32-chars-ok!")
	if err != nil {
		t.Fatalf("NewJWTService: %v", err)
	}
	authSvc := auth.NewService(
		config.Config{OpenGoogleSignIn: true},
		appPool,
		jwtSvc,
		fakeGoogleAuth{user: auth.VerifiedGoogleUser{
			Sub:           "sub-m1-outsider-" + uuid.NewString()[:8],
			Email:         outsiderEmail,
			EmailVerified: true,
			Name:          "Outsider Adypu",
		}},
		nil,
		slog.New(slog.NewTextHandler(io.Discard, nil)),
	)
	loginResp, err := authSvc.LoginWithIDToken(ctx, "fake-id-token", "", "127.0.0.1", "m1-test")
	if err != nil {
		t.Fatalf("OpenGoogleSignIn LoginWithIDToken failed: %v", err)
	}
	if _, err := authSvc.RefreshTokens(ctx, loginResp.RefreshToken, "127.0.0.1", "m1-test"); err != nil {
		t.Fatalf("OpenGoogleSignIn RefreshTokens failed: %v", err)
	}

	// 6. Worker recovery: failing email.send job moves cleanly to PENDING (never DONE or stuck RUNNING).
	failPayload, _ := json.Marshal(map[string]any{
		"category":       mailer.CategoryIncidentCritical,
		"incidentId":     uuid.New().String(),
		"recipientId":    uMismatch.String(),
		"title":          "Retry test",
		"incidentType":   "SAFETY",
		"idempotencyKey": "m1g-fail-" + uuid.NewString()[:8],
		"eventId":        eventID.String(),
	})
	var failJobID uuid.UUID
	if err := adminPool.QueryRow(ctx, `INSERT INTO jobs (kind, payload, status, run_at) VALUES ('email.send',$1::jsonb,'PENDING',NOW()-INTERVAL '1 second') RETURNING id`,
		string(failPayload)).Scan(&failJobID); err != nil {
		t.Fatalf("seed fail job: %v", err)
	}
	t.Cleanup(func() {
		_, _ = adminPool.Exec(context.Background(), `DELETE FROM jobs WHERE id = $1`, failJobID)
		_, _ = adminPool.Exec(context.Background(), `DELETE FROM email_deliveries WHERE idempotency_key LIKE 'm1g-fail-%'`)
	})
	w := worker.New(config.WorkerConfig{WorkerMaxRetries: 4}, workerPool, slog.New(slog.NewTextHandler(io.Discard, nil)))
	w.ProcessTekronJobsWithDeps(ctx, payment.FakeGateway{}, alwaysFailMailer{})

	var jobStatus string
	var jobAttempts int
	if err := adminPool.QueryRow(ctx, `SELECT status::text, attempts FROM jobs WHERE id = $1`, failJobID).Scan(&jobStatus, &jobAttempts); err != nil {
		t.Fatalf("query fail job: %v", err)
	}
	if jobStatus != "PENDING" || jobAttempts != 1 {
		t.Fatalf("expected failed email job to retry as PENDING (attempts=1), got status=%q attempts=%d", jobStatus, jobAttempts)
	}
}
