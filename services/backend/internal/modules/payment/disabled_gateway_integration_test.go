package payment

import (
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
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestDisabledGatewayRejectsBeforeReservationAndEnabledSucceeds(t *testing.T) {
	pool := openPaymentTestPool(t)
	ctx := context.Background()

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	userID := uuid.New()
	festID := uuid.New()
	eventID := uuid.New()
	regID := uuid.New()
	idempKey := "dg-idem-" + uuid.NewString()

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = pool.Exec(cCtx, `DELETE FROM payment_order_reservations WHERE registration_id = $1`, regID)
		_, _ = pool.Exec(cCtx, `DELETE FROM payments WHERE registration_id = $1`, regID)
		_, _ = pool.Exec(cCtx, `DELETE FROM event_registrations WHERE id = $1`, regID)
		_, _ = pool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, eventID)
		_, _ = pool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = pool.Exec(cCtx, `DELETE FROM users WHERE id = $1`, userID)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'DG User', 'PARTICIPANT')`,
		userID, "sub-"+userID.String()[:8], "dg-"+userID.String()[:8]+"@example.com")
	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'DG Fest', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, "dgfest-"+uuid.NewString()[:8])
	mustExec(`INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, is_paid, price_paise, max_capacity, registration_state, registration_type, created_by) VALUES ($1, $2, $3, 'DG Event', NOW()+INTERVAL '2 days', NOW()+INTERVAL '3 days', 'PUBLISHED', 'PUBLIC', 'COMPETITION', 'PUBLISHED', true, 25000, 10, 'OPEN', 'INDIVIDUAL', $4)`,
		eventID, festID, "dgev-"+uuid.NewString()[:8], userID)
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, hold_expires_at, ticket_code) VALUES ($1, $2, $3, 'PENDING_PAYMENT', 'ATTENDEE', 25000, NOW()+INTERVAL '10 minutes', $4)`,
		regID, eventID, userID, "DG"+uuid.NewString()[:6])

	postCheckout := func(router chi.Router) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/registrations/"+regID.String()+"/payments", nil)
		req.Header.Set("Idempotency-Key", idempKey)
		req = req.WithContext(middleware.WithAuthenticatedUserID(req.Context(), userID))
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// 1. Live mode with missing Razorpay credentials falls back to DisabledGateway -> 503, zero DB writes.
	disabledHandler := NewHandler(appPool, config.Config{PaymentsMode: "live"}, nil)
	disabledRouter := chi.NewRouter()
	disabledHandler.MountRoutes(disabledRouter, func(next http.Handler) http.Handler { return next })

	rec1 := postCheckout(disabledRouter)
	if rec1.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 Service Unavailable for disabled gateway, got %d: %s", rec1.Code, rec1.Body.String())
	}
	var errBody struct {
		Code string `json:"code"`
	}
	_ = json.Unmarshal(rec1.Body.Bytes(), &errBody)
	if errBody.Code != "GATEWAY_DISABLED" {
		t.Fatalf("expected GATEWAY_DISABLED code, got %q (%s)", errBody.Code, rec1.Body.String())
	}

	// Retrying while disabled must remain 503 with zero reservations or payments.
	rec2 := postCheckout(disabledRouter)
	if rec2.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 on retry while disabled, got %d", rec2.Code)
	}
	var resCount, payCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM payment_order_reservations WHERE registration_id = $1`, regID).Scan(&resCount); err != nil {
		t.Fatalf("count reservations: %v", err)
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM payments WHERE registration_id = $1`, regID).Scan(&payCount); err != nil {
		t.Fatalf("count payments: %v", err)
	}
	if resCount != 0 || payCount != 0 {
		t.Fatalf("expected zero orphan reservations/payments, got reservations=%d payments=%d", resCount, payCount)
	}

	// 2. Enabled gateway (FakeGateway in test mode) succeeds and replays idempotently with same key.
	enabledHandler := NewHandler(appPool, config.Config{PaymentsMode: "test"}, FakeGateway{WebhookSecret: "whsec_dg"})
	enabledRouter := chi.NewRouter()
	enabledHandler.MountRoutes(enabledRouter, func(next http.Handler) http.Handler { return next })

	okRec := postCheckout(enabledRouter)
	if okRec.Code != http.StatusCreated {
		t.Fatalf("expected 201 Created for enabled gateway, got %d: %s", okRec.Code, okRec.Body.String())
	}
	var created struct {
		Payment struct {
			ID string `json:"id"`
		} `json:"payment"`
		Order OrderResponse `json:"order"`
	}
	if err := json.Unmarshal(okRec.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode enabled response: %v", err)
	}

	replayRec := postCheckout(enabledRouter)
	if replayRec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK on idempotent replay, got %d: %s", replayRec.Code, replayRec.Body.String())
	}
	var replayed struct {
		Payment struct {
			ID string `json:"id"`
		} `json:"payment"`
		Order OrderResponse `json:"order"`
	}
	_ = json.Unmarshal(replayRec.Body.Bytes(), &replayed)
	if replayed.Payment.ID != created.Payment.ID || replayed.Order.GatewayOrderID != created.Order.GatewayOrderID {
		t.Fatalf("expected identical idempotent replay, got %+v vs %+v", replayed, created)
	}

	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM payment_order_reservations WHERE registration_id = $1`, regID).Scan(&resCount); err != nil {
		t.Fatalf("recount reservations: %v", err)
	}
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM payments WHERE registration_id = $1`, regID).Scan(&payCount); err != nil {
		t.Fatalf("recount payments: %v", err)
	}
	if resCount != 0 || payCount != 1 {
		t.Fatalf("expected reservations=0 payments=1 after enabled checkout, got reservations=%d payments=%d", resCount, payCount)
	}
}
