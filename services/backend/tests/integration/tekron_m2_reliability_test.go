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
	"strings"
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

func TestTekronM2RegistrationTeamWaitlistAndWorkerReliability(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	workerPool := openPoolForEnv(t, "WORKER_DATABASE_URL", pgx.QueryExecModeExec)
	ctx := context.Background()
	cfg := database.DefaultConfig(os.Getenv("DATABASE_URL"), "")
	cfg.MaxConns = 2
	appPool, err := database.NewAppPool(ctx, cfg)
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	festID, deptID := uuid.New(), uuid.New()
	evPaused, evWL, evClosedWL, evTeam := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	users := []uuid.UUID{uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()}
	u0, u1, u2, u3, u4 := users[0], users[1], users[2], users[3], users[4]
	intentID := uuid.New()
	regExp := uuid.New()
	regTeamLeader, teamID := uuid.New(), uuid.New()
	payNoGW, regNoGW := uuid.New(), uuid.New()
	stuckJob, unknownJob, wlJob, closedWLJob, refundJob := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE id IN ($1,$2,$3,$4,$5) OR payload::text LIKE '%' || $6 || '%' OR payload::text LIKE '%' || $7 || '%'`,
			stuckJob, unknownJob, wlJob, closedWLJob, refundJob, evWL.String(), evTeam.String())
		_, _ = adminPool.Exec(cCtx, `DELETE FROM registration_intents WHERE id = $1`, intentID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM payments WHERE id = $1`, payNoGW)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id IN ($1,$2,$3,$4)`, evPaused, evWL, evClosedWL, evTeam)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM teams WHERE id = $1`, teamID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1,$2,$3,$4)`, evPaused, evWL, evClosedWL, evTeam)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM participant_profiles WHERE user_id = ANY($1)`, users)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM departments WHERE id = $1`, deptID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, users)
	})

	for _, u := range users {
		if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1,$2,$3,'M2 User','PARTICIPANT')`,
			u, "sub-m2-"+u.String()[:8], "m2-"+u.String()[:8]+"@example.com"); err != nil {
			t.Fatalf("seed user: %v", err)
		}
		if _, err := adminPool.Exec(ctx, `INSERT INTO participant_profiles (user_id, phone, organisation_raw, terms_version, terms_accepted_at) VALUES ($1,'+919999900001','ADYPU',1,NOW())`, u); err != nil {
			t.Fatalf("seed profile: %v", err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1,$2,'M2 Fest',NOW(),NOW()+INTERVAL '3 days','Campus','PUBLISHED')`,
		festID, "m2-fest-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO departments (id, fest_id, name, slug) VALUES ($1,$2,'Ops','ops')`, deptID, festID); err != nil {
		t.Fatalf("seed dept: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO events (id, title, slug, start_time, end_time, event_type, state, visibility, fest_visibility, registration_state, registration_type, max_capacity, team_min, team_max, waitlist_enabled, fest_id, department_id, created_by, updated_at)
		VALUES
		  ($1,'Scheduled Ev',$5,NOW()+INTERVAL '1 day',NOW()+INTERVAL '2 days','WORKSHOP','PUBLISHED','PUBLIC','PUBLISHED','SCHEDULED','INDIVIDUAL',10,1,1,false,$9,$10,$11,NOW()),
		  ($2,'WL Open Ev',$6,NOW()+INTERVAL '1 day',NOW()+INTERVAL '2 days','WORKSHOP','PUBLISHED','PUBLIC','PUBLISHED','OPEN','INDIVIDUAL',3,1,1,true,$9,$10,$11,NOW()),
		  ($3,'WL Closed Ev',$7,NOW()+INTERVAL '1 day',NOW()+INTERVAL '2 days','WORKSHOP','PUBLISHED','PUBLIC','PUBLISHED','CLOSED','INDIVIDUAL',3,1,1,true,$9,$10,$11,NOW()),
		  ($4,'Team Ev',$8,NOW()+INTERVAL '1 day',NOW()+INTERVAL '2 days','HACKATHON','PUBLISHED','PUBLIC','PUBLISHED','OPEN','TEAM',10,1,4,false,$9,$10,$11,NOW())
	`, evPaused, evWL, evClosedWL, evTeam,
		"m2-p-"+uuid.NewString()[:6], "m2-wl-"+uuid.NewString()[:6], "m2-wlc-"+uuid.NewString()[:6], "m2-tm-"+uuid.NewString()[:6],
		festID, deptID, u0); err != nil {
		t.Fatalf("seed events: %v", err)
	}

	// B8: expired intent must commit EXPIRED status when returning 410.
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO registration_intents (id, event_id, user_id, action, registration_type, status, expires_at)
		VALUES ($1,$2,$3,'INDIVIDUAL','INDIVIDUAL','CLAIMED',NOW()-INTERVAL '5 minutes')
	`, intentID, evWL, u0); err != nil {
		t.Fatalf("seed intent: %v", err)
	}
	// B9c: confirmed team for join-by-code confirmation email test.
	joinCode := strings.ToUpper("M2" + uuid.NewString()[:4])
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO teams (id, event_id, name, normalized_name, leader_id, join_code, status)
		VALUES ($1,$2,'M2 Team','m2 team',$3,$4,'FORMING')
	`, teamID, evTeam, u0, joinCode); err != nil {
		t.Fatalf("seed team: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status)
		VALUES ($1,$2,$3,$4,'REGISTERED')
	`, regTeamLeader, evTeam, u0, teamID); err != nil {
		t.Fatalf("seed leader reg: %v", err)
	}
	// B9 cancel EXPIRED row test.
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO event_registrations (id, event_id, user_id, registration_status)
		VALUES ($1,$2,$3,'EXPIRED')
	`, regExp, evWL, u4); err != nil {
		t.Fatalf("seed expired reg: %v", err)
	}

	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	r.Route("/v1", func(sub chi.Router) {
		tekronreg.NewHandler(appPool, config.Config{PaymentsMode: "test"}).MountRoutes(sub, passAuth, passAuth)
	})
	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// B8 assertion.
	if rec := do(u0, http.MethodGet, "/v1/me/registration-intents/"+intentID.String(), ""); rec.Code != http.StatusGone {
		t.Fatalf("B8: expected 410 INTENT_EXPIRED, got %d %s", rec.Code, rec.Body.String())
	}
	var intentStatus string
	if err := adminPool.QueryRow(ctx, `SELECT status FROM registration_intents WHERE id = $1`, intentID).Scan(&intentStatus); err != nil || intentStatus != "EXPIRED" {
		t.Fatalf("B8: expected committed EXPIRED intent status, got %q (err=%v)", intentStatus, err)
	}

	// B9a: DRAFT event rejects registration.
	if rec := do(u1, http.MethodPost, "/v1/tekron/events/"+evPaused.String()+"/register", `{}`); rec.Code != http.StatusConflict {
		t.Fatalf("B9a: DRAFT event registration expected 409, got %d %s", rec.Code, rec.Body.String())
	}

	if _, err := adminPool.Exec(ctx, `UPDATE events SET registration_state='OPEN',registration_start_time=NOW()+interval '1 hour',registration_end_time=NOW()+interval '3 hours' WHERE id=$1`, evPaused); err != nil {
		t.Fatal(err)
	}
	if rec := do(u1, "POST", "/v1/tekron/events/"+evPaused.String()+"/register", "{}"); rec.Code != 409 {
		t.Errorf("future window returned %d", rec.Code)
	}
	if _, err := adminPool.Exec(ctx, `UPDATE events SET registration_start_time=NOW()-interval '3 hours',registration_end_time=NOW()-interval '1 hour' WHERE id=$1`, evPaused); err != nil {
		t.Fatal(err)
	}
	if rec := do(u2, "POST", "/v1/tekron/events/"+evPaused.String()+"/register", "{}"); rec.Code != 409 {
		t.Errorf("closed window returned %d", rec.Code)
	}
	// Five users race for one remaining seat through two application connections.
	if _, err := adminPool.Exec(ctx, `UPDATE events SET registration_end_time=now()+interval '1 hour',max_capacity=1 WHERE id=$1`, evPaused); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := adminPool.Exec(ctx, "DELETE FROM jobs WHERE payload->>'eventId'=$1", evPaused.String()); err != nil {
			t.Error(err)
		}
		if _, err := adminPool.Exec(ctx, "DELETE FROM email_deliveries WHERE event_id=$1", evPaused); err != nil {
			t.Error(err)
		}
	})
	codes := make(chan int, len(users))
	start := make(chan struct{})
	for _, u := range users {
		go func() {
			<-start
			codes <- do(u, http.MethodPost, "/v1/tekron/events/"+evPaused.String()+"/register", "{}").Code
		}()
	}
	close(start)
	created := 0
	for range users {
		switch code := <-codes; code {
		case http.StatusCreated:
			created++
		case http.StatusConflict:
		default:
			t.Errorf("last seat response: %d", code)
		}
	}
	var seats, count int
	if err := adminPool.QueryRow(ctx, `SELECT public.tekron_event_active_seat_count(id),registration_count FROM events WHERE id=$1`, evPaused).Scan(&seats, &count); err != nil {
		t.Fatal(err)
	}
	if created != 1 || seats != 1 || count != 1 {
		t.Fatalf("last seat created=%d seats=%d count=%d", created, seats, count)
	}
	// B9b: EXPIRED registration cannot be cancelled.
	if rec := do(u4, http.MethodDelete, "/v1/tekron/registrations/"+regExp.String(), ""); rec.Code != http.StatusConflict {
		t.Fatalf("B9b: cancel EXPIRED registration expected 409, got %d %s", rec.Code, rec.Body.String())
	}

	// B9c: joinTeamByCode enqueues BOOKING_CONFIRMED email job.
	if rec := do(u1, http.MethodPost, "/v1/tekron/events/"+evTeam.String()+"/teams/join-by-code", `{"joinCode":"`+joinCode+`"}`); rec.Code != http.StatusCreated {
		t.Fatalf("B9c: joinTeamByCode expected 201, got %d %s", rec.Code, rec.Body.String())
	}
	var joinEmails int
	_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM jobs WHERE kind = 'email.send' AND payload::text LIKE '%BOOKING_CONFIRMED%' AND payload::text LIKE '%' || $1 || '%'`, evTeam.String()).Scan(&joinEmails)
	if joinEmails != 1 {
		t.Fatalf("B9c: expected 1 BOOKING_CONFIRMED email job on team join, got %d", joinEmails)
	}

	// B10 + B11: seed 3 waitlisted users on OPEN event, 1 on CLOSED event, stuck final-attempt job, unknown job, empty-gw refund job.
	for i, u := range []uuid.UUID{u0, u1, u2} {
		if _, err := adminPool.Exec(ctx, `INSERT INTO event_registrations (id, event_id, user_id, registration_status, waitlist_position) VALUES ($1,$2,$3,'WAITLISTED',$4)`,
			uuid.New(), evWL, u, i+1); err != nil {
			t.Fatalf("seed waitlist: %v", err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO event_registrations (id, event_id, user_id, registration_status, waitlist_position) VALUES ($1,$2,$3,'WAITLISTED',1)`,
		uuid.New(), evClosedWL, u0); err != nil {
		t.Fatalf("seed closed waitlist: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO event_registrations (id, event_id, user_id, registration_status) VALUES ($1,$2,$3,'CANCELLED')`,
		regNoGW, evClosedWL, u3); err != nil {
		t.Fatalf("seed regNoGW: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO payments (id, registration_id, gateway, gateway_order_id, amount_paise, is_test, status, idempotency_key) VALUES ($1,$2,'razorpay','ord_nogw',50000,true,'REFUND_PENDING',$3)`,
		payNoGW, regNoGW, "idem-nogw-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("seed payNoGW: %v", err)
	}
	wlPayload, _ := json.Marshal(map[string]any{"eventId": evWL})
	cwlPayload, _ := json.Marshal(map[string]any{"eventId": evClosedWL})
	refPayload, _ := json.Marshal(map[string]any{"paymentId": payNoGW})
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO jobs (id, kind, payload, status, attempts, locked_at, run_at)
		VALUES
		  ($1,'email.send','{}'::jsonb,'RUNNING',5,NOW()-INTERVAL '10 minutes',NOW()-INTERVAL '10 minutes'),
		  ($2,'bogus.kind','{}'::jsonb,'PENDING',0,NULL,NOW()-INTERVAL '1 second'),
		  ($3,'waitlist.promote',$6::jsonb,'PENDING',0,NULL,NOW()-INTERVAL '1 second'),
		  ($4,'waitlist.promote',$7::jsonb,'PENDING',0,NULL,NOW()-INTERVAL '1 second'),
		  ($5,'payment.refund',$8::jsonb,'PENDING',0,NULL,NOW()-INTERVAL '1 second')
	`, stuckJob, unknownJob, wlJob, closedWLJob, refundJob, string(wlPayload), string(cwlPayload), string(refPayload)); err != nil {
		t.Fatalf("seed worker jobs: %v", err)
	}

	// Queue more deliveries than one worker claim, plus duplicate work for
	// each key. Keep all work inside this event and the fake provider.
	prefix := "backlog-" + evPaused.String() + "-"
	if tag, err := adminPool.Exec(ctx, `
        INSERT INTO jobs(kind,payload,run_at)
        SELECT 'email.send',jsonb_build_object('category','BOOKING_CONFIRMED',
          'eventId',event_id,'registrationId',id,'idempotencyKey',$2::text||n),now()-interval '5 seconds'
        FROM event_registrations CROSS JOIN generate_series(1,25) n CROSS JOIN generate_series(1,2) copies
        WHERE event_id=$1 AND registration_status='REGISTERED'`, evPaused, prefix); err != nil || tag.RowsAffected() != 50 {
		t.Fatalf("seed delivery backlog: %v", err)
	}
	w := worker.New(config.WorkerConfig{WorkerMaxRetries: 4}, workerPool, slog.New(slog.NewTextHandler(io.Discard, nil)))
	fake := &mailer.FakeMailer{}
	for range 5 {
		w.ProcessTekronJobsWithDeps(ctx, payment.FakeGateway{}, fake)
	}
	deliveries := make(map[string]int, 25)
	for _, msg := range fake.Sent {
		if strings.HasPrefix(msg.IdempotencyKey, prefix) {
			deliveries[msg.IdempotencyKey]++
		}
	}
	if len(deliveries) != 25 {
		t.Fatalf("delivered %d distinct backlog emails", len(deliveries))
	}
	for _, n := range deliveries {
		if n != 1 {
			t.Fatalf("duplicate backlog sends: %d", n)
		}
	}

	for name, id := range map[string]uuid.UUID{"stuckFinalAttempt": stuckJob, "unknownKind": unknownJob, "missingGWRefund": refundJob} {
		var st string
		_ = adminPool.QueryRow(ctx, `SELECT status::text FROM jobs WHERE id = $1`, id).Scan(&st)
		if st != "FAILED" {
			t.Fatalf("B10/B11: %s expected FAILED, got %q", name, st)
		}
	}
	var promotedOpen, promotedClosed int
	_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM event_registrations WHERE event_id = $1 AND registration_status = 'REGISTERED'`, evWL).Scan(&promotedOpen)
	_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM event_registrations WHERE event_id = $1 AND registration_status = 'REGISTERED'`, evClosedWL).Scan(&promotedClosed)
	if promotedOpen != 3 || promotedClosed != 0 {
		t.Fatalf("B10: expected 3 promoted on OPEN event and 0 on CLOSED event, got open=%d closed=%d", promotedOpen, promotedClosed)
	}
}
