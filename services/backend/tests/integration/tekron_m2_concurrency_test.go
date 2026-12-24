package integration

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/mailer"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/payment"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/tekronreg"
	"github.com/nst-sdc/nst--events/services/backend/internal/worker"
)

func TestTekronM2ConcurrentCancelConfirmAndWaitlistBatches(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	workerPool := openPoolForEnv(t, "WORKER_DATABASE_URL", pgx.QueryExecModeExec)
	ctx := context.Background()
	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	const secret = "m2-conc-secret"
	festID, deptID := uuid.New(), uuid.New()
	evPay, evWL, evEnded := uuid.New(), uuid.New(), uuid.New()

	// 10 buyer users for concurrent cancel+confirm rounds, plus 25 waitlist users.
	const rounds = 10
	const wlTotal = 25
	allUsers := make([]uuid.UUID, 0, rounds+wlTotal)
	for i := 0; i < rounds+wlTotal; i++ {
		allUsers = append(allUsers, uuid.New())
	}
	regIDs := make([]uuid.UUID, 0, rounds)
	payIDs := make([]uuid.UUID, 0, rounds)

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%' OR payload::text LIKE '%' || $2 || '%'`, evWL.String(), evEnded.String())
		for _, pid := range payIDs {
			_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%'`, pid.String())
			_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_id = $1`, pid)
		}
		for _, rid := range regIDs {
			_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%'`, rid.String())
		}
		_, _ = adminPool.Exec(cCtx, `DELETE FROM payments WHERE registration_id IN (SELECT id FROM event_registrations WHERE event_id = $1)`, evPay)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id IN ($1,$2,$3)`, evPay, evWL, evEnded)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1,$2,$3)`, evPay, evWL, evEnded)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM departments WHERE id = $1`, deptID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	for _, u := range allUsers {
		if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1,$2,$3,'M2 Conc','PARTICIPANT')`,
			u, "sub-m2c-"+u.String()[:8], "m2c-"+u.String()[:8]+"@example.com"); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1,$2,'M2 Conc Fest',NOW(),NOW()+INTERVAL '3 days','Campus','PUBLISHED')`,
		festID, "m2c-fest-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO departments (id, fest_id, name, slug) VALUES ($1,$2,'Ops','ops')`, deptID, festID); err != nil {
		t.Fatalf("seed dept: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO events (id, title, slug, start_time, end_time, event_type, state, visibility, fest_visibility, registration_state, registration_type, max_capacity, is_paid, price_paise, waitlist_enabled, fest_id, department_id, created_by, updated_at)
		VALUES
		  ($1,'Paid Conc',$4,NOW()+INTERVAL '2 days',NOW()+INTERVAL '3 days','WORKSHOP','PUBLISHED','PUBLIC','PUBLISHED','OPEN','INDIVIDUAL',100,true,50000,false,$7,$8,$9,NOW()),
		  ($2,'WL 25',$5,NOW()+INTERVAL '1 day',NOW()+INTERVAL '2 days','WORKSHOP','PUBLISHED','PUBLIC','PUBLISHED','OPEN','INDIVIDUAL',25,false,0,true,$7,$8,$9,NOW()),
		  ($3,'Ended Ev',$6,NOW()-INTERVAL '2 days',NOW()-INTERVAL '1 day','WORKSHOP','PUBLISHED','PUBLIC','PUBLISHED','OPEN','INDIVIDUAL',25,false,0,true,$7,$8,$9,NOW())
	`, evPay, evWL, evEnded, "m2c-p-"+uuid.NewString()[:6], "m2c-wl-"+uuid.NewString()[:6], "m2c-e-"+uuid.NewString()[:6], festID, deptID, allUsers[0]); err != nil {
		t.Fatalf("seed events: %v", err)
	}

	cfg := config.Config{PaymentsMode: "test", PaymentWebhookSecret: secret}
	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	r.Route("/v1", func(sub chi.Router) {
		tekronreg.NewHandler(appPool, cfg).MountRoutes(sub, passAuth, passAuth)
		payment.NewHandler(appPool, cfg, payment.FakeGateway{WebhookSecret: secret}).MountRoutes(sub, passAuth)
	})

	// 1. Concurrent cancelRegistration + confirmPayment across 10 independent registrations.
	for i := 0; i < rounds; i++ {
		uid := allUsers[i]
		rid, pid := uuid.New(), uuid.New()
		regIDs = append(regIDs, rid)
		payIDs = append(payIDs, pid)
		ordID := "ord_m2c_" + pid.String()[:8]
		gwPayID := "pay_m2c_" + pid.String()[:8]

		if _, err := adminPool.Exec(ctx, `
			INSERT INTO event_registrations (id, event_id, user_id, registration_status, hold_expires_at)
			VALUES ($1,$2,$3,'PENDING_PAYMENT',NOW()+INTERVAL '10 minutes')
		`, rid, evPay, uid); err != nil {
			t.Fatalf("seed reg: %v", err)
		}
		if _, err := adminPool.Exec(ctx, `
			INSERT INTO payments (id, registration_id, gateway, gateway_order_id, amount_paise, is_test, status, idempotency_key)
			VALUES ($1,$2,'fake',$3,50000,true,'CREATED',$4)
		`, pid, rid, ordID, "idem-m2c-"+pid.String()); err != nil {
			t.Fatalf("seed pay: %v", err)
		}

		sig := signFake(secret, ordID+"|"+gwPayID)
		start := make(chan struct{})
		var wg sync.WaitGroup
		var cancelCode, confirmCode int
		wg.Add(2)
		go func() {
			defer wg.Done()
			<-start
			req := httptest.NewRequestWithContext(ctx, http.MethodDelete, "/v1/tekron/registrations/"+rid.String(), nil)
			req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, uid))
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, req)
			cancelCode = rec.Code
		}()
		go func() {
			defer wg.Done()
			<-start
			req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/payments/"+pid.String()+"/confirm",
				bytes.NewBufferString(`{"gatewayPaymentId":"`+gwPayID+`","signature":"`+sig+`"}`))
			req.Header.Set("Content-Type", "application/json")
			req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, uid))
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, req)
			confirmCode = rec.Code
		}()
		close(start)
		wg.Wait()

		if cancelCode != http.StatusOK || confirmCode != http.StatusOK {
			t.Fatalf("round %d: expected both 200 (no deadlock), got cancel=%d confirm=%d", i, cancelCode, confirmCode)
		}
		var regSt, paySt string
		var refJobs int
		_ = adminPool.QueryRow(ctx, `SELECT registration_status::text FROM event_registrations WHERE id = $1`, rid).Scan(&regSt)
		_ = adminPool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, pid).Scan(&paySt)
		_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM jobs WHERE kind = 'payment.refund' AND payload::text LIKE '%' || $1 || '%'`, pid.String()).Scan(&refJobs)
		if regSt != "CANCELLED" || paySt != "REFUND_PENDING" || refJobs != 1 {
			t.Fatalf("round %d inconsistent state: reg=%q pay=%q refundJobs=%d", i, regSt, paySt, refJobs)
		}
	}

	// 2. 25 waitlisted users promoted across multiple batches (batch cap = 20) + FIFO order + ended event = 0.
	wlUsers := allUsers[rounds:]
	wlRegIDs := make([]uuid.UUID, wlTotal)
	for i, u := range wlUsers {
		rid := uuid.New()
		wlRegIDs[i] = rid
		if _, err := adminPool.Exec(ctx, `
			INSERT INTO event_registrations (id, event_id, user_id, registration_status, waitlist_position, registered_at)
			VALUES ($1,$2,$3,'WAITLISTED',$4,$5)
		`, rid, evWL, u, i+1, time.Now().UTC().Add(time.Duration(i)*time.Second)); err != nil {
			t.Fatalf("seed wl %d: %v", i, err)
		}
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO event_registrations (id, event_id, user_id, registration_status, waitlist_position)
		VALUES ($1,$2,$3,'WAITLISTED',1)
	`, uuid.New(), evEnded, wlUsers[0]); err != nil {
		t.Fatalf("seed ended wl: %v", err)
	}

	w := worker.New(config.WorkerConfig{WorkerMaxRetries: 4}, workerPool, slog.New(slog.NewTextHandler(io.Discard, nil)))
	enqueueWL := func(ev uuid.UUID) {
		p, _ := json.Marshal(map[string]any{"eventId": ev})
		if _, err := adminPool.Exec(ctx, `INSERT INTO jobs (kind, payload, status, run_at) VALUES ('waitlist.promote',$1::jsonb,'PENDING',NOW()-INTERVAL '1 second')`, string(p)); err != nil {
			t.Fatalf("enqueue wl: %v", err)
		}
	}
	countPromoted := func(ev uuid.UUID) int {
		var n int
		_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM event_registrations WHERE event_id = $1 AND registration_status = 'REGISTERED'`, ev).Scan(&n)
		return n
	}

	// Enqueue EXACTLY ONE promotion job for the 25-user OPEN event (plus one for the ended event).
	enqueueWL(evWL)
	enqueueWL(evEnded)
	w.ProcessTekronJobsWithDeps(ctx, payment.FakeGateway{}, &mailer.FakeMailer{})
	if got := countPromoted(evWL); got != 20 {
		t.Fatalf("batch 1 expected 20 promoted, got %d", got)
	}
	for i := 0; i < 20; i++ {
		var st string
		_ = adminPool.QueryRow(ctx, `SELECT registration_status::text FROM event_registrations WHERE id = $1`, wlRegIDs[i]).Scan(&st)
		if st != "REGISTERED" {
			t.Fatalf("FIFO violation: position %d expected REGISTERED, got %q", i+1, st)
		}
	}
	if got := countPromoted(evEnded); got != 0 {
		t.Fatalf("ended event expected 0 promoted, got %d", got)
	}

	// Verify EXACTLY ONE follow-up waitlist.promote job was auto-enqueued, then run normal worker loop without manual enqueue.
	var pendingWL int
	_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM jobs WHERE kind = 'waitlist.promote' AND status = 'PENDING' AND payload->>'eventId' = $1`, evWL.String()).Scan(&pendingWL)
	if pendingWL != 1 {
		t.Fatalf("expected 1 auto-enqueued follow-up waitlist.promote job, got %d", pendingWL)
	}

	for tick := 0; tick < 5; tick++ {
		w.ProcessTekronJobsWithDeps(ctx, payment.FakeGateway{}, &mailer.FakeMailer{})
		_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM jobs WHERE kind = 'waitlist.promote' AND status = 'PENDING' AND payload->>'eventId' = $1`, evWL.String()).Scan(&pendingWL)
		if pendingWL == 0 {
			break
		}
	}
	if got := countPromoted(evWL); got != 25 {
		t.Fatalf("auto-chained waitlist drain expected 25 promoted, got %d", got)
	}
	if pendingWL != 0 {
		t.Fatalf("expected waitlist queue idle (0 pending), got %d", pendingWL)
	}

	// Duplicate promotion job after full drain must remain idempotent.
	enqueueWL(evWL)
	w.ProcessTekronJobsWithDeps(ctx, payment.FakeGateway{}, &mailer.FakeMailer{})
	if got := countPromoted(evWL); got != 25 {
		t.Fatalf("duplicate promotion job expected 25 promoted (idempotent), got %d", got)
	}
}
