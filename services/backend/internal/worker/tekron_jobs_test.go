package worker

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/mailer"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/payment"
)

func openWorkerTestPool(t testing.TB, key string) *pgxpool.Pool {
	t.Helper()
	dbURL := strings.TrimSpace(os.Getenv(key))
	if dbURL == "" {
		t.Skip("DATABASE_URL not set; skipping worker DB integration test")
	}
	cfg, err := pgxpool.ParseConfig(database.SanitizeDatabaseURL(dbURL))
	if err != nil {
		t.Fatalf("parse db config: %v", err)
	}
	// Explicitly test QueryExecModeExec (PgBouncer compatibility + JSONB parameter handling).
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatalf("connect db: %v", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		t.Skipf("postgres unreachable (%v); skipping worker DB integration test", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestWorkerJSONBEnqueueStaleLeaseAndIdempotentHandlers(t *testing.T) {
	pool := openWorkerTestPool(t, "DIRECT_DATABASE_URL")
	runtimePool := openWorkerTestPool(t, "WORKER_DATABASE_URL")
	ctx := context.Background()

	userID := uuid.New()
	wlUserID := uuid.New()
	festID := uuid.New()
	eventID := uuid.New()
	regID := uuid.New()
	wlRegID := uuid.New()
	payID := uuid.New()
	slug := "worker-test-" + uuid.NewString()[:8]

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = pool.Exec(cCtx, `DELETE FROM email_deliveries WHERE event_id = $1`, eventID)
		_, _ = pool.Exec(cCtx, `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%' OR payload::text LIKE '%' || $2 || '%'`, eventID.String(), payID.String())
		_, _ = pool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_id = $1`, payID)
		_, _ = pool.Exec(cCtx, `DELETE FROM payments WHERE id = $1`, payID)
		_, _ = pool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id = $1`, eventID)
		_, _ = pool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, eventID)
		_, _ = pool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = pool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2)`, userID, wlUserID)
	})

	if _, err := pool.Exec(ctx, `
		INSERT INTO users (id, google_sub, email, full_name, global_role)
		VALUES ($1, $2, $3, 'Worker Test User', 'PARTICIPANT'),
		       ($4, $5, $6, 'Worker Waitlist User', 'PARTICIPANT')
	`, userID, "sub-"+userID.String()[:8], "worker-"+uuid.NewString()[:8]+"@example.com",
		wlUserID, "sub-"+wlUserID.String()[:8], "worker-wl-"+uuid.NewString()[:8]+"@example.com"); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status)
		VALUES ($1, $2, 'Worker Fest', NOW(), NOW() + INTERVAL '4 days', 'Campus', 'PUBLISHED')
	`, festID, "fest-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("insert fest: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, is_paid, price_paise, max_capacity, waitlist_enabled, registration_state, registration_type, created_by)
		VALUES ($1, $2, $3, 'Worker Event', NOW() + INTERVAL '2 days', NOW() + INTERVAL '3 days', 'PUBLISHED','PUBLIC','COMPETITION', 'PUBLISHED', false, 0, 1, true, 'OPEN', 'INDIVIDUAL', $4)
	`, eventID, festID, slug, userID); err != nil {
		t.Fatalf("insert event: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, ticket_code, ticket_secret)
		VALUES ($1, $2, $3, 'CANCELLED', 'ATTENDEE', $4, 'sec1')
	`, regID, eventID, userID, "T"+uuid.NewString()[:7]); err != nil {
		t.Fatalf("insert reg: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, waitlist_position, ticket_code, ticket_secret)
		VALUES ($1, $2, $3, 'WAITLISTED', 'ATTENDEE', 1, $4, 'sec2')
	`, wlRegID, eventID, wlUserID, "W"+uuid.NewString()[:7]); err != nil {
		t.Fatalf("insert waitlisted reg: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO payments (id, registration_id, gateway, gateway_order_id, gateway_payment_id, amount_paise, is_test, status, idempotency_key)
		VALUES ($1, $2, 'fake', $3, $4, 25000, true, 'REFUND_PENDING', $5)
	`, payID, regID, "ord_"+uuid.NewString()[:8], "pay_"+uuid.NewString()[:8], "idem-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("insert payment: %v", err)
	}

	// Enqueue jobs using sqlc.EnqueueJob under QueryExecModeExec to verify JSONB parameter handling.
	q := sqlc.New(pool)
	refundPayload, _ := json.Marshal(map[string]any{"paymentId": payID, "reason": "User cancelled"})
	if err := q.EnqueueJob(ctx, sqlc.EnqueueJobParams{
		Kind:    "payment.refund",
		Payload: string(refundPayload),
		RunAt:   time.Now().UTC().Add(-time.Minute),
	}); err != nil {
		t.Fatalf("EnqueueJob payment.refund under QueryExecModeExec failed: %v", err)
	}
	var refundJob struct{ ID uuid.UUID }
	if err := pool.QueryRow(ctx, `SELECT id FROM jobs WHERE kind = 'payment.refund' AND payload::text LIKE '%' || $1 || '%' LIMIT 1`, payID.String()).Scan(&refundJob.ID); err != nil {
		t.Fatalf("lookup enqueued refund job: %v", err)
	}

	// Simulate a stale RUNNING job whose worker crashed >5 minutes ago.
	wlPayload, _ := json.Marshal(map[string]any{"eventId": eventID})
	if err := q.EnqueueJob(ctx, sqlc.EnqueueJobParams{
		Kind:    "waitlist.promote",
		Payload: string(wlPayload),
		RunAt:   time.Now().UTC().Add(-10 * time.Minute),
	}); err != nil {
		t.Fatalf("EnqueueJob waitlist.promote failed: %v", err)
	}
	var staleJob struct{ ID uuid.UUID }
	if err := pool.QueryRow(ctx, `SELECT id FROM jobs WHERE kind = 'waitlist.promote' AND payload::text LIKE '%' || $1 || '%' LIMIT 1`, eventID.String()).Scan(&staleJob.ID); err != nil {
		t.Fatalf("lookup enqueued waitlist job: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		UPDATE jobs SET status = 'RUNNING', locked_at = NOW() - INTERVAL '6 minutes' WHERE id = $1
	`, staleJob.ID); err != nil {
		t.Fatalf("mark stale RUNNING job: %v", err)
	}

	// Also verify stored payload is valid JSONB in PostgreSQL.
	var storedPayID string
	if err := pool.QueryRow(ctx, `SELECT payload->>'paymentId' FROM jobs WHERE id = $1`, refundJob.ID).Scan(&storedPayID); err != nil {
		t.Fatalf("read JSONB payload->>'paymentId': %v", err)
	}
	if storedPayID != payID.String() {
		t.Fatalf("expected JSONB paymentId %s, got %s", payID, storedPayID)
	}

	w := &Worker{
		cfg:  config.WorkerConfig{PaymentsMode: "test", MailerMode: "fake"},
		pool: runtimePool,
	}
	fm := &mailer.FakeMailer{}

	// Run two concurrent worker passes to test SKIP LOCKED + email_deliveries idempotency.
	var wg sync.WaitGroup
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			w.ProcessTekronJobsWithDeps(ctx, payment.FakeGateway{}, fm)
		}()
	}
	wg.Wait()

	// Run a second pass to process the email.send jobs enqueued by refund + waitlist promotion.
	w.ProcessTekronJobsWithDeps(ctx, payment.FakeGateway{}, fm)

	var payStatus string
	var gwRefundID *string
	if err := pool.QueryRow(ctx, `SELECT status::text, gateway_refund_id FROM payments WHERE id = $1`, payID).Scan(&payStatus, &gwRefundID); err != nil {
		t.Fatalf("query payment: %v", err)
	}
	if payStatus != "REFUNDED" || gwRefundID == nil || *gwRefundID == "" {
		var jobStatus, lastErr string
		_ = pool.QueryRow(ctx, `SELECT status::text, COALESCE(last_error, '') FROM jobs WHERE id = $1`, refundJob.ID).Scan(&jobStatus, &lastErr)
		t.Fatalf("expected REFUNDED with gateway_refund_id, got status=%s refundID=%v (job status=%s last_error=%q)", payStatus, gwRefundID, jobStatus, lastErr)
	}

	var wlStatus string
	if err := pool.QueryRow(ctx, `SELECT registration_status::text FROM event_registrations WHERE id = $1`, wlRegID).Scan(&wlStatus); err != nil {
		t.Fatalf("query waitlisted reg: %v", err)
	}
	if wlStatus != "REGISTERED" {
		t.Fatalf("expected waitlisted registration to be promoted to REGISTERED, got %s", wlStatus)
	}

	var sentCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*)::int FROM email_deliveries WHERE event_id = $1 AND status = 'SENT'`, eventID).Scan(&sentCount); err != nil {
		t.Fatalf("query email_deliveries: %v", err)
	}
	if sentCount < 2 {
		t.Fatalf("expected at least 2 SENT email_deliveries (refund + waitlist), got %d", sentCount)
	}

	// Exercise an asynchronous gateway through a local stand-in. A provider
	// receipt alone must not trigger the successful-refund email.
	if _, err := pool.Exec(ctx, "UPDATE payments SET status='REFUND_PENDING',gateway='razorpay',gateway_refund_id=NULL WHERE id=$1", payID); err != nil {
		t.Fatal(err)
	}
	gw := &asyncRefundGateway{}
	payload, err := json.Marshal(struct {
		PaymentID uuid.UUID `json:"paymentId"`
	}{payID})
	if err != nil {
		t.Fatal(err)
	}
	claim := jobRow{ID: refundJob.ID, Payload: payload}
	if err := pool.QueryRow(ctx, `UPDATE jobs SET status='RUNNING',locked_at=now(),attempts=attempts+1,lease_token=gen_random_uuid() WHERE id=$1 RETURNING attempts,lease_token`, refundJob.ID).Scan(&claim.Attempts, &claim.Token); err != nil {
		t.Fatal(err)
	}
	liveWorker := &Worker{pool: runtimePool, cfg: config.WorkerConfig{PaymentsMode: "live"}}
	if err := liveWorker.handleRefundJob(ctx, gw, claim); err == nil || gw.calls != 0 {
		t.Fatal("live worker must refuse test payment")
	}
	for range 2 {
		if err := w.handleRefundJob(ctx, gw, claim); err != nil {
			t.Fatal(err)
		}
	}
	if err := pool.QueryRow(ctx, "SELECT status::text, gateway_refund_id FROM payments WHERE id=$1", payID).Scan(&payStatus, &gwRefundID); err != nil {
		t.Fatal(err)
	}
	if payStatus != "REFUND_PENDING" || gwRefundID == nil || *gwRefundID != "async" || gw.calls != 1 {
		t.Fatalf("expected one pending async refund, status=%s calls=%d", payStatus, gw.calls)
	}

	// Lose a response, then simulate a process stopping after acceptance by
	// cancelling the transaction that would record the provider receipt.
	for _, lost := range []bool{true, false} {
		if _, err := pool.Exec(ctx, "UPDATE payments SET gateway_refund_id=NULL, refund_error=NULL WHERE id=$1", payID); err != nil {
			t.Fatal(err)
		}
		sendCtx, stop := context.WithCancel(ctx)
		fault := &interruptedRefund{stop: stop, lost: lost}
		results := make(chan error, 2)
		for range 2 {
			go func() { results <- w.handleRefundJob(sendCtx, fault, claim) }()
		}
		for range 2 {
			if err := <-results; err == nil {
				t.Error("uncertain attempt reported as successful")
			}
		}
		stop()
		if err := w.handleRefundJob(ctx, fault, claim); err == nil || !w.isPermanentJobError(err) {
			t.Fatal("restart must request manual reconciliation")
		}
		var pending bool
		if err := pool.QueryRow(ctx, `SELECT status='REFUND_PENDING' AND gateway_refund_id IS NULL
     AND refund_error IS NOT NULL AND EXISTS(SELECT 1 FROM audit_logs WHERE entity_id=$1 AND action='REFUND_DISPATCH_STARTED')
     FROM payments WHERE id=$1`, payID).Scan(&pending); err != nil || !pending || fault.calls.Load() != 1 {
			t.Fatalf("lost=%v pending=%v dispatches=%d err=%v", lost, pending, fault.calls.Load(), err)
		}
	}
}

type interruptedRefund struct {
	payment.FakeGateway
	calls atomic.Int32
	stop  context.CancelFunc
	lost  bool
}

func (*interruptedRefund) Name() string { return "razorpay" }
func (g *interruptedRefund) Refund(context.Context, string, int64, string) (string, error) {
	g.calls.Add(1)
	if g.lost {
		return "", context.DeadlineExceeded
	}
	g.stop()
	return "accepted", nil
}

type asyncRefundGateway struct {
	payment.FakeGateway
	calls int
}

func (*asyncRefundGateway) Name() string { return "razorpay" }
func (g *asyncRefundGateway) Refund(context.Context, string, int64, string) (string, error) {
	g.calls++
	return "async", nil
}

// BenchmarkWorkerClaim measures one scoped transaction, including the round
// trips to lock the job, check its target through RLS's helper and commit.
func BenchmarkWorkerClaim(b *testing.B) {
	admin := openWorkerTestPool(b, "DIRECT_DATABASE_URL")
	w := Worker{pool: openWorkerTestPool(b, "WORKER_DATABASE_URL")}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	job := jobRow{ID: uuid.New(), Attempts: 1, Token: uuid.New()}
	event := uuid.NewString()
	if _, err := admin.Exec(ctx, `INSERT INTO jobs(id,kind,payload,status,attempts,locked_at,lease_token)
 VALUES($1,'waitlist.promote',jsonb_build_object('eventId',$2::text),'RUNNING',1,now(),$3)`, job.ID, event, job.Token); err != nil {
		b.Fatal(err)
	}
	defer func() {
		cleanup, stop := context.WithTimeout(context.Background(), 5*time.Second)
		defer stop()
		if _, err := admin.Exec(cleanup, "DELETE FROM jobs WHERE id=$1", job.ID); err != nil {
			b.Error(err)
		}
	}()
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		var target string
		err := w.withClaim(ctx, job, func(tx pgx.Tx, _ *sqlc.Queries) error {
			return tx.QueryRow(ctx, "SELECT public.worker_target('waitlist.promote','eventId')").Scan(&target)
		})
		if err != nil || target != event {
			b.Fatalf("claim target mismatch: %v", err)
		}
	}
	b.StopTimer()
}
