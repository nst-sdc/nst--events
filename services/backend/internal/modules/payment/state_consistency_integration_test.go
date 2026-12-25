package payment

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestPaymentAndRegistrationStateConsistencyIntegration(t *testing.T) {
	pool := openPaymentTestPool(t)
	ctx := context.Background()

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	whSecret := "whsec_consistency_test"
	gw := FakeGateway{WebhookSecret: whSecret}
	h := NewHandler(appPool, config.Config{PaymentsMode: "test"}, gw)
	r := chi.NewRouter()
	h.MountRoutes(r, func(next http.Handler) http.Handler { return next })

	festID := uuid.New()
	evTeamID := uuid.New()
	evSoloID := uuid.New()
	u1, u2, u3 := uuid.New(), uuid.New(), uuid.New()
	teamID := uuid.New()
	regTeam := uuid.New()
	regLate := uuid.New()
	regDeleted := uuid.New()
	payTeam := uuid.New()
	payLate := uuid.New()
	payDeleted := uuid.New()
	allRegs := []uuid.UUID{regTeam, regLate, regDeleted}
	allPays := []uuid.UUID{payTeam, payLate, payDeleted}

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = pool.Exec(cCtx, `DELETE FROM jobs WHERE payload->>'paymentId' IN ($1, $2, $3)`, payTeam.String(), payLate.String(), payDeleted.String())
		_, _ = pool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_type = 'TEKRON_PAYMENT' AND entity_id = ANY($1)`, allPays)
		_, _ = pool.Exec(cCtx, `DELETE FROM payments WHERE id = ANY($1)`, allPays)
		_, _ = pool.Exec(cCtx, `DELETE FROM event_registrations WHERE id = ANY($1)`, allRegs)
		_, _ = pool.Exec(cCtx, `DELETE FROM teams WHERE id = $1`, teamID)
		_, _ = pool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1, $2)`, evTeamID, evSoloID)
		_, _ = pool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = pool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2, $3)`, u1, u2, u3)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'SC Fest', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, "scfest-"+uuid.NewString()[:8])
	for _, uid := range []uuid.UUID{u1, u2, u3} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'SC User', 'PARTICIPANT')`,
			uid, "sub-"+uid.String()[:8], "sc-"+uid.String()[:8]+"@example.com")
	}
	mustExec(`INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, is_paid, price_paise, max_capacity, registration_state, registration_type, team_min, team_max, created_by) VALUES
		($1, $3, $4, 'Paid Team SC', NOW()+INTERVAL '2 days', NOW()+INTERVAL '3 days', 'PUBLISHED', 'PUBLIC', 'HACKATHON', 'PUBLISHED', true, 50000, 10, 'OPEN', 'TEAM', 1, 4, $6),
		($2, $3, $5, 'Paid Solo SC', NOW()+INTERVAL '2 days', NOW()+INTERVAL '3 days', 'PUBLISHED', 'PUBLIC', 'COMPETITION', 'PUBLISHED', true, 25000, 10, 'OPEN', 'INDIVIDUAL', NULL, NULL, $6)`,
		evTeamID, evSoloID, festID, "sct-"+uuid.NewString()[:8], "scs-"+uuid.NewString()[:8], u1)
	mustExec(`INSERT INTO teams (id, event_id, name, normalized_name, leader_id, join_code, status) VALUES ($1, $2, 'SCTeam', 'scteam', $3, $4, 'FORMING')`,
		teamID, evTeamID, u1, "SC"+strings.ToUpper(uuid.NewString()[:4]))

	tc := func(p string) string { return p + strings.ToUpper(uuid.NewString()[:6]) }
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status, participation_role, price_quoted_paise, hold_expires_at, ticket_code) VALUES ($1, $2, $3, $4, 'PENDING_PAYMENT', 'ATTENDEE', 50000, NOW()+INTERVAL '10 minutes', $5)`,
		regTeam, evTeamID, u1, teamID, tc("ST"))
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, hold_expires_at, ticket_code) VALUES ($1, $2, $3, 'PENDING_PAYMENT', 'ATTENDEE', 25000, NOW()-INTERVAL '5 minutes', $4)`,
		regLate, evSoloID, u2, tc("SL"))
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, hold_expires_at, ticket_code, deleted_at) VALUES ($1, $2, $3, 'PENDING_PAYMENT', 'ATTENDEE', 25000, NOW()+INTERVAL '10 minutes', $4, NOW())`,
		regDeleted, evSoloID, u3, tc("SD"))

	ordTeam := "fake_order_sc_t_" + uuid.NewString()[:8]
	ordLate := "fake_order_sc_l_" + uuid.NewString()[:8]
	ordDel := "fake_order_sc_d_" + uuid.NewString()[:8]
	mustExec(`INSERT INTO payments (id, registration_id, gateway, gateway_order_id, amount_paise, status, idempotency_key) VALUES
		($1, $4, 'fake', $7, 50000, 'CREATED', $10),
		($2, $5, 'fake', $8, 25000, 'CREATED', $11),
		($3, $6, 'fake', $9, 25000, 'CREATED', $12)`,
		payTeam, payLate, payDeleted, regTeam, regLate, regDeleted, ordTeam, ordLate, ordDel,
		"sc-idem-t-"+uuid.NewString(), "sc-idem-l-"+uuid.NewString(), "sc-idem-d-"+uuid.NewString())

	postWH := func(evID, evType, orderID, gwPayID string, amount int64) *httptest.ResponseRecorder {
		raw, _ := json.Marshal(map[string]any{
			"event_id":           evID,
			"event_type":         evType,
			"gateway_order_id":   orderID,
			"gateway_payment_id": gwPayID,
			"amount_paise":       amount,
			"currency":           "INR",
		})
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/webhooks/payments", bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Gateway-Signature", signTestHMAC(whSecret, raw))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. Concurrent confirmPayment + payment.captured webhook on paid team reg confirm exactly once.
	gwPayTeam := "fake_pay_sc_t_" + uuid.NewString()[:8]
	sig := signTestHMAC(whSecret, []byte(ordTeam+"|"+gwPayTeam))
	var wg sync.WaitGroup
	wg.Add(2)
	var cCode, wCode int
	go func() {
		defer wg.Done()
		body, _ := json.Marshal(map[string]string{"gatewayPaymentId": gwPayTeam, "signature": sig})
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/payments/"+payTeam.String()+"/confirm", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req = req.WithContext(middleware.WithAuthenticatedUserID(req.Context(), u1))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		cCode = rec.Code
	}()
	go func() {
		defer wg.Done()
		wCode = postWH("evt_sc_cap_1", "payment.captured", ordTeam, gwPayTeam, 50000).Code
	}()
	wg.Wait()
	if cCode != http.StatusOK || wCode != http.StatusOK {
		t.Fatalf("expected both concurrent confirm & webhook to return 200, got confirm=%d webhook=%d", cCode, wCode)
	}

	var payStatus, regStatus, teamStatus string
	var confirmEmailCount int
	if err := pool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, payTeam).Scan(&payStatus); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT registration_status::text FROM event_registrations WHERE id = $1`, regTeam).Scan(&regStatus); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT status::text FROM teams WHERE id = $1`, teamID).Scan(&teamStatus); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM jobs WHERE kind = 'email.send' AND payload->>'category' = 'BOOKING_CONFIRMED' AND payload->>'paymentId' = $1`, payTeam.String()).Scan(&confirmEmailCount); err != nil {
		t.Fatal(err)
	}
	if payStatus != "PAID" || regStatus != "REGISTERED" || teamStatus != "REGISTERED" || confirmEmailCount != 1 {
		t.Fatalf("unexpected team confirm state: pay=%s reg=%s team=%s emails=%d", payStatus, regStatus, teamStatus, confirmEmailCount)
	}

	// 2. Out-of-order payment.failed webhook must not regress PAID payment or REGISTERED reg.
	if rec := postWH("evt_sc_fail_late", "payment.failed", ordTeam, gwPayTeam, 50000); rec.Code != http.StatusOK {
		t.Fatalf("out-of-order payment.failed = %d", rec.Code)
	}
	if err := pool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, payTeam).Scan(&payStatus); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT registration_status::text FROM event_registrations WHERE id = $1`, regTeam).Scan(&regStatus); err != nil {
		t.Fatal(err)
	}
	if payStatus != "PAID" || regStatus != "REGISTERED" {
		t.Fatalf("out-of-order payment.failed regressed state: pay=%s reg=%s", payStatus, regStatus)
	}

	// 3. Duplicate payment.captured webhook returns duplicate=true.
	dupRec := postWH("evt_sc_cap_1", "payment.captured", ordTeam, gwPayTeam, 50000)
	if dupRec.Code != http.StatusOK || !strings.Contains(dupRec.Body.String(), `"duplicate":true`) {
		t.Fatalf("expected duplicate=true, got %d: %s", dupRec.Code, dupRec.Body.String())
	}

	// 4. Late capture after hold expiry must NOT confirm registration; must queue REFUND_PENDING.
	lateRec := postWH("evt_sc_late_cap", "payment.captured", ordLate, "fake_pay_sc_l_"+uuid.NewString()[:8], 25000)
	if lateRec.Code != http.StatusOK {
		t.Fatalf("late payment.captured = %d: %s", lateRec.Code, lateRec.Body.String())
	}
	if err := pool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, payLate).Scan(&payStatus); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT registration_status::text FROM event_registrations WHERE id = $1`, regLate).Scan(&regStatus); err != nil {
		t.Fatal(err)
	}
	if payStatus != "REFUND_PENDING" || regStatus != "PENDING_PAYMENT" {
		t.Fatalf("late capture must trigger REFUND_PENDING without confirming: pay=%s reg=%s", payStatus, regStatus)
	}

	// 5. Soft-deleted PENDING_PAYMENT registration must NOT confirm; must queue REFUND_PENDING.
	delRec := postWH("evt_sc_del_cap", "payment.captured", ordDel, "fake_pay_sc_d_"+uuid.NewString()[:8], 25000)
	if delRec.Code != http.StatusOK {
		t.Fatalf("deleted reg payment.captured = %d: %s", delRec.Code, delRec.Body.String())
	}
	if err := pool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, payDeleted).Scan(&payStatus); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT registration_status::text FROM event_registrations WHERE id = $1`, regDeleted).Scan(&regStatus); err != nil {
		t.Fatal(err)
	}
	if payStatus != "REFUND_PENDING" || regStatus != "PENDING_PAYMENT" {
		t.Fatalf("soft-deleted reg capture must trigger REFUND_PENDING without confirming: pay=%s reg=%s", payStatus, regStatus)
	}
}
