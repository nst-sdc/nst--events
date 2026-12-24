package worker

import (
	"context"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
)

func TestExpiredPaymentReservationCleanupIntegration(t *testing.T) {
	directURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	workerURL := strings.TrimSpace(os.Getenv("WORKER_DATABASE_URL"))
	if directURL == "" || workerURL == "" {
		t.Skip("DIRECT_DATABASE_URL or WORKER_DATABASE_URL not set; skipping reservation cleanup integration test")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(directURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping reservation cleanup integration test", err)
	}

	workerPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(workerURL))
	if err != nil {
		t.Fatalf("connect worker db: %v", err)
	}
	defer workerPool.Close()

	withWorkerTx := func(txCtx context.Context, fn func(pgx.Tx, *sqlc.Queries) error) error {
		tx, bErr := workerPool.Begin(txCtx)
		if bErr != nil {
			return bErr
		}
		defer func() { _ = tx.Rollback(context.Background()) }()
		if err := fn(tx, sqlc.New(tx)); err != nil {
			return err
		}
		return tx.Commit(txCtx)
	}

	userID := uuid.New()
	festID := uuid.New()
	evID := uuid.New()
	regExpiredHold := uuid.New()
	regCancelled := uuid.New()
	regActive := uuid.New()
	regCaptured := uuid.New()
	regUncertain := uuid.New()
	allRegs := []uuid.UUID{regExpiredHold, regCancelled, regActive, regCaptured, regUncertain}

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_type = 'TEKRON_PAYMENT_RESERVATION' AND entity_id IN (SELECT id FROM event_registrations WHERE event_id = $1)`, evID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM payment_order_reservations WHERE registration_id IN (SELECT id FROM event_registrations WHERE event_id = $1)`, evID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM payments WHERE registration_id IN (SELECT id FROM event_registrations WHERE event_id = $1)`, evID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id = $1`, evID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, evID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = $1`, userID)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'RC User', 'PARTICIPANT')`,
		userID, "sub-"+userID.String()[:8], "rc-"+userID.String()[:8]+"@example.com")
	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'RC Fest', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, "rcfest-"+uuid.NewString()[:8])
	mustExec(`INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, is_paid, price_paise, max_capacity, registration_state, registration_type, created_by) VALUES ($1, $2, $3, 'RC Event', NOW()+INTERVAL '2 days', NOW()+INTERVAL '3 days', 'PUBLISHED', 'PUBLIC', 'COMPETITION', 'PUBLISHED', true, 10000, 10, 'OPEN', 'INDIVIDUAL', $4)`,
		evID, festID, "rcev-"+uuid.NewString()[:8], userID)

	tc := func(prefix string) string { return prefix + strings.ToUpper(uuid.NewString()[:6]) }
	// 1. Eligible: expired hold, old reservation, no payment.
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, hold_expires_at, ticket_code, deleted_at) VALUES ($1, $2, $3, 'PENDING_PAYMENT', 'ATTENDEE', 10000, NOW()-INTERVAL '40 minutes', $4, NOW())`, regExpiredHold, evID, userID, tc("EH"))
	// 2. Eligible: cancelled registration, old reservation, no payment.
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, ticket_code, deleted_at) VALUES ($1, $2, $3, 'CANCELLED', 'ATTENDEE', 10000, $4, NOW())`, regCancelled, evID, userID, tc("CN"))
	// 3. NOT eligible: active unexpired PENDING_PAYMENT hold.
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, hold_expires_at, ticket_code) VALUES ($1, $2, $3, 'PENDING_PAYMENT', 'ATTENDEE', 10000, NOW()+INTERVAL '10 minutes', $4)`, regActive, evID, userID, tc("AC"))
	// 4. NOT eligible: confirmed registration with PAID payment.
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, ticket_code, deleted_at) VALUES ($1, $2, $3, 'REGISTERED', 'ATTENDEE', 10000, $4, NOW())`, regCaptured, evID, userID, tc("CP"))
	// 5. NOT eligible: cancelled registration with SUBMISSION_UNCERTAIN payment.
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, ticket_code, deleted_at) VALUES ($1, $2, $3, 'CANCELLED', 'ATTENDEE', 10000, $4, NOW())`, regUncertain, evID, userID, tc("UN"))

	// Reservations (all aged past 1800s TTL so only safety predicates separate them).
	for _, item := range []struct {
		regID uuid.UUID
		key   string
	}{
		{regExpiredHold, "rc-secret-exp-" + uuid.NewString()},
		{regCancelled, "rc-secret-can-" + uuid.NewString()},
		{regActive, "rc-secret-act-" + uuid.NewString()},
		{regCaptured, "rc-secret-cap-" + uuid.NewString()},
		{regUncertain, "rc-secret-unc-" + uuid.NewString()},
	} {
		mustExec(`INSERT INTO payment_order_reservations (registration_id, receipt, idempotency_key, amount_paise, gateway, is_test, created_at) VALUES ($1, gen_random_uuid(), $2, 10000, 'razorpay', true, NOW()-INTERVAL '2 hours')`, item.regID, item.key)
	}

	mustExec(`INSERT INTO payments (id, registration_id, gateway, gateway_order_id, amount_paise, status, idempotency_key) VALUES (gen_random_uuid(), $1, 'razorpay', $2, 10000, 'PAID', $3)`,
		regCaptured, "ord_cap_"+uuid.NewString()[:8], "pay-cap-"+uuid.NewString())
	mustExec(`INSERT INTO payments (id, registration_id, gateway, gateway_order_id, amount_paise, status, refund_error, idempotency_key) VALUES (gen_random_uuid(), $1, 'razorpay', $2, 10000, 'REFUND_PENDING', 'SUBMISSION_UNCERTAIN', $3)`,
		regUncertain, "ord_unc_"+uuid.NewString()[:8], "pay-unc-"+uuid.NewString())

	// Run two concurrent workers against the same reservations.
	var wg sync.WaitGroup
	wg.Add(2)
	counts := make([]int, 2)
	errs := make([]error, 2)
	for i := 0; i < 2; i++ {
		go func(idx int) {
			defer wg.Done()
			counts[idx], errs[idx] = RunExpiredPaymentReservationCleanup(ctx, withWorkerTx, 1800, 100, nil)
		}(i)
	}
	wg.Wait()

	if errs[0] != nil || errs[1] != nil {
		t.Fatalf("concurrent cleanup errors: %v, %v", errs[0], errs[1])
	}
	if total := counts[0] + counts[1]; total < 2 {
		t.Fatalf("expected at least 2 expired reservations cleaned across concurrent workers, got %d (%v)", total, counts)
	}

	// Verify exact surviving set.
	for _, tc := range []struct {
		name   string
		regID  uuid.UUID
		exists bool
	}{
		{"expired_hold", regExpiredHold, false},
		{"cancelled", regCancelled, false},
		{"active", regActive, true},
		{"captured", regCaptured, true},
		{"uncertain", regUncertain, true},
	} {
		var present bool
		if err := adminPool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM payment_order_reservations WHERE registration_id = $1)`, tc.regID).Scan(&present); err != nil {
			t.Fatalf("check %s: %v", tc.name, err)
		}
		if present != tc.exists {
			t.Fatalf("reservation %s present=%v, want %v", tc.name, present, tc.exists)
		}
	}

	// Verify audit rows created exactly once per cleaned reservation and do not leak idempotency_key.
	var auditCount int
	var leaked bool
	if err := adminPool.QueryRow(ctx, `
		SELECT COUNT(*), COALESCE(BOOL_OR(previous_state::text LIKE '%rc-secret-%'), false)
		FROM audit_logs
		WHERE entity_type = 'TEKRON_PAYMENT_RESERVATION'
		  AND action = 'RESERVATION_EXPIRED_CLEANUP'
		  AND entity_id = ANY($1)
	`, allRegs).Scan(&auditCount, &leaked); err != nil {
		t.Fatalf("check audit logs: %v", err)
	}
	if auditCount != 2 || leaked {
		t.Fatalf("expected auditCount=2 leaked=false, got auditCount=%d leaked=%v", auditCount, leaked)
	}

	// Re-running cleanup is idempotent (0 cleaned).
	again, err := RunExpiredPaymentReservationCleanup(ctx, withWorkerTx, 1800, 100, nil)
	if err != nil || again != 0 {
		t.Fatalf("expected idempotent rerun=0, got %d (err=%v)", again, err)
	}
}
