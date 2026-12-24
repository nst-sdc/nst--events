package integration

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/fest"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/mailer"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/payment"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/profile"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/tekronreg"
	"github.com/nst-sdc/nst--events/services/backend/internal/worker"
)

type transientFailMailer struct {
	mu    sync.Mutex
	calls int
}

func (m *transientFailMailer) Send(_ context.Context, _ mailer.EmailMessage) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.calls++
	return "", errors.New("simulated transient SES throttle")
}

// The CI pooler matrix connects DIRECT_DATABASE_URL as nst_app for LISTEN.
// Fixture writes belong on the separate admin connection. Older isolated
// test runners only provide a privileged DIRECT_DATABASE_URL.
func openTekronFixturePool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	key := "ADMIN_DATABASE_URL"
	if strings.TrimSpace(os.Getenv(key)) == "" {
		key = "DIRECT_DATABASE_URL"
	}
	return openPoolForEnv(t, key, pgx.QueryExecModeExec)
}

func openPoolForEnv(t *testing.T, envKey string, mode pgx.QueryExecMode) *pgxpool.Pool {
	t.Helper()
	raw := strings.TrimSpace(os.Getenv(envKey))
	if raw == "" {
		t.Skipf("%s not set; skipping Tekron 6.6 runtime acceptance test", envKey)
	}
	cfg, err := pgxpool.ParseConfig(database.SanitizeDatabaseURL(raw))
	if err != nil {
		t.Fatalf("parse %s: %v", envKey, err)
	}
	cfg.ConnConfig.DefaultQueryExecMode = mode
	cfg.MaxConns = 4
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatalf("connect %s: %v", envKey, err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		t.Fatalf("cannot reach configured %s: %v", envKey, err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestTekron66DirectRuntimeAcceptance(t *testing.T) {
	// Privileged pool ONLY for seeding and cleaning up disposable test fixtures.
	adminPool := openTekronFixturePool(t)
	// Real least-privilege runtime pools (no SET ROLE).
	appRawPool := openPoolForEnv(t, "DATABASE_URL", pgx.QueryExecModeExec)
	workerPool := openPoolForEnv(t, "WORKER_DATABASE_URL", pgx.QueryExecModeExec)

	ctx := context.Background()

	// Verify effective identities directly on each pool.
	appPriv, err := database.AssertLeastPrivilegeRole(ctx, appRawPool, "api")
	if err != nil {
		t.Fatalf("DATABASE_URL failed least-privilege check: %v", err)
	}
	workerPriv, err := database.AssertLeastPrivilegeRole(ctx, workerPool, "worker")
	if err != nil {
		t.Fatalf("WORKER_DATABASE_URL failed least-privilege check: %v", err)
	}
	t.Logf("API role: current_user=%s session_user=%s rolsuper=%v rolbypassrls=%v",
		appPriv.CurrentUser, appPriv.SessionUser, appPriv.IsSuperuser, appPriv.BypassRLS)
	t.Logf("Worker role: current_user=%s session_user=%s rolsuper=%v rolbypassrls=%v",
		workerPriv.CurrentUser, workerPriv.SessionUser, workerPriv.IsSuperuser, workerPriv.BypassRLS)

	appDBCfg := database.DefaultConfig(os.Getenv("DATABASE_URL"), "")
	appDBCfg.MaxConns = 1 // Force pool reuse for context-leak verification!
	appDBCfg.MinConns = 1
	appPool, err := database.NewAppPool(ctx, appDBCfg)
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	// Seed disposable test fixtures using adminPool.
	u1 := uuid.New()
	u2 := uuid.New()
	orgID := uuid.New()
	festID := uuid.New()
	evID := uuid.New()
	evCapID := uuid.New()
	evSlug := "acc-ev-" + uuid.NewString()[:8]
	evCapSlug := "acc-cap-" + uuid.NewString()[:8]
	festSlug := "acc-fest-" + uuid.NewString()[:8]
	payID := uuid.New()
	refundRegID := uuid.New()

	// Track all disposable job IDs so we NEVER touch pre-existing historical jobs.
	var disposableJobIDs []uuid.UUID

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		for _, jid := range disposableJobIDs {
			_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE id = $1`, jid)
		}
		_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%' OR payload::text LIKE '%' || $2 || '%' OR payload::text LIKE '%' || $3 || '%'`,
			evID.String(), evCapID.String(), payID.String())
		_, _ = adminPool.Exec(cCtx, `DELETE FROM email_deliveries WHERE event_id IN ($1, $2)`, evID, evCapID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_id = $1`, payID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM payments WHERE id = $1`, payID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM registration_intents WHERE event_id IN ($1, $2)`, evID, evCapID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id IN ($1, $2)`, evID, evCapID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM participant_profiles WHERE user_id IN ($1, $2)`, u1, u2)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1, $2)`, evID, evCapID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM organisations WHERE id = $1`, orgID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2)`, u1, u2)
	})

	if _, err := adminPool.Exec(ctx, `
		INSERT INTO users (id, google_sub, email, full_name, global_role)
		VALUES ($1, $2, $3, 'Acc User One', 'PARTICIPANT'),
		       ($4, $5, $6, 'Acc User Two', 'PARTICIPANT')
	`, u1, "sub-a-"+u1.String()[:8], "acc-u1-"+uuid.NewString()[:8]+"@example.com",
		u2, "sub-b-"+u2.String()[:8], "acc-u2-"+uuid.NewString()[:8]+"@example.com"); err != nil {
		t.Fatalf("seed users: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO organisations (id, name, normalized_name)
		VALUES ($1, 'Acceptance Test College', $2)
	`, orgID, "acceptance test college "+uuid.NewString()[:8]); err != nil {
		t.Fatalf("seed org: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status)
		VALUES ($1, $2, 'Acceptance Fest', NOW(), NOW() + INTERVAL '4 days', 'Campus', 'PUBLISHED')
	`, festID, festSlug); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO events (id, fest_id, slug, title, start_time, end_time, event_type, state, visibility, fest_visibility, is_paid, price_paise, max_capacity, waitlist_enabled, registration_state, registration_type, created_by)
		VALUES ($1, $2, $3, 'Acc Open Event', NOW() + INTERVAL '1 day', NOW() + INTERVAL '1 day 2 hours', 'COMPETITION', 'PUBLISHED', 'PUBLIC', 'PUBLISHED', false, 0, 10, true, 'OPEN', 'INDIVIDUAL', $6),
		       ($4, $2, $5, 'Acc Cap Event', NOW() + INTERVAL '2 days', NOW() + INTERVAL '2 days 2 hours', 'COMPETITION', 'PUBLISHED', 'PUBLIC', 'PUBLISHED', false, 0, 1, true, 'OPEN', 'INDIVIDUAL', $6)
	`, evID, festID, evSlug, evCapID, evCapSlug, u1); err != nil {
		t.Fatalf("seed events: %v", err)
	}

	// Build real router with real handlers backed by nst_app AppPool.
	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	festH := fest.NewHandler(appPool, config.Config{})
	profH := profile.NewHandler(appPool)
	regH := tekronreg.NewHandler(appPool, config.Config{PaymentsMode: "test"})
	r.Route("/v1", func(sub chi.Router) {
		festH.MountPublicRoutes(sub, passAuth)
		profH.MountRoutes(sub, passAuth)
		regH.MountRoutes(sub, passAuth, passAuth)
	})

	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		if actor != uuid.Nil {
			req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// --- SECTION 2: API ACCEPTANCE UNDER nst_app ---
	t.Run("API_PublicAndProfileAndRegistration", func(t *testing.T) {
		// 1. Public event listing & detail.
		if rec := do(uuid.Nil, http.MethodGet, "/v1/fests/"+festSlug+"/events", ""); rec.Code != http.StatusOK {
			t.Fatalf("list public events: got %d %s", rec.Code, rec.Body.String())
		}
		if rec := do(uuid.Nil, http.MethodGet, "/v1/fests/"+festSlug+"/events/"+evSlug, ""); rec.Code != http.StatusOK {
			t.Fatalf("get public event detail: got %d %s", rec.Code, rec.Body.String())
		}

		// 2 & 3. Profile update + read + terms for u1 and u2.
		for _, u := range []uuid.UUID{u1, u2} {
			upBody := `{"fullName":"Acc Participant","phone":"9876543210","organisationId":"` + orgID.String() + `","city":"Pune","state":"MH","collegeYear":2,"tshirtSize":"M","acceptTerms":true}`
			if rec := do(u, http.MethodPatch, "/v1/me/profile", upBody); rec.Code != http.StatusOK {
				t.Fatalf("patch profile %s: got %d %s", u, rec.Code, rec.Body.String())
			}
			if rec := do(u, http.MethodPost, "/v1/me/terms", `{"version":1}`); rec.Code != http.StatusOK {
				t.Fatalf("accept terms %s: got %d %s", u, rec.Code, rec.Body.String())
			}
			if rec := do(u, http.MethodGet, "/v1/me/profile", ""); rec.Code != http.StatusOK {
				t.Fatalf("get profile %s: got %d %s", u, rec.Code, rec.Body.String())
			}
		}

		// 4. Guest registration intent creation.
		createRec := do(uuid.Nil, http.MethodPost, "/v1/registration-intents", `{"eventId":"`+evID.String()+`","action":"INDIVIDUAL","returnPath":"/tekron/`+evSlug+`"}`)
		if createRec.Code != http.StatusCreated && createRec.Code != http.StatusOK {
			t.Fatalf("create intent: got %d %s", createRec.Code, createRec.Body.String())
		}
		var intentResp struct {
			ID string `json:"intentId"`
		}
		if err := json.Unmarshal(createRec.Body.Bytes(), &intentResp); err != nil || intentResp.ID == "" {
			t.Fatalf("decode intent: %v %s", err, createRec.Body.String())
		}

		// 5. Claim by u1 succeeds.
		if rec := do(u1, http.MethodPost, "/v1/me/registration-intents/"+intentResp.ID+"/claim", ""); rec.Code != http.StatusOK {
			t.Fatalf("u1 claim intent: got %d %s", rec.Code, rec.Body.String())
		}

		// 6. Cross-user claim by u2 rejected (404 via RLS hiding u1's claimed intent, or 403/409).
		if rec := do(u2, http.MethodPost, "/v1/me/registration-intents/"+intentResp.ID+"/claim", ""); rec.Code != http.StatusNotFound && rec.Code != http.StatusForbidden && rec.Code != http.StatusConflict {
			t.Fatalf("u2 cross-user claim expected 404/403/409, got %d %s", rec.Code, rec.Body.String())
		}

		// 7. Registration confirmation via real API.
		regRec := do(u1, http.MethodPost, "/v1/tekron/events/"+evID.String()+"/register", `{"intentId":"`+intentResp.ID+`"}`)
		if regRec.Code != http.StatusCreated && regRec.Code != http.StatusOK {
			t.Fatalf("u1 register solo: got %d %s", regRec.Code, regRec.Body.String())
		}

		// 8. Duplicate registration prevention (idempotent return of existing registration with duplicate=true).
		dupRec := do(u1, http.MethodPost, "/v1/tekron/events/"+evID.String()+"/register", `{}`)
		if dupRec.Code != http.StatusConflict && dupRec.Code != http.StatusCreated && dupRec.Code != http.StatusOK {
			t.Fatalf("u1 duplicate register unexpected status %d %s", dupRec.Code, dupRec.Body.String())
		}
		if dupRec.Code != http.StatusConflict {
			var dupBody struct {
				Duplicate bool `json:"duplicate"`
			}
			_ = json.Unmarshal(dupRec.Body.Bytes(), &dupBody)
			if !dupBody.Duplicate {
				t.Fatalf("expected duplicate=true on repeat registration, got %s", dupRec.Body.String())
			}
		}

		// 9. Capacity-safe registration on max_capacity=1 event: u1 -> REGISTERED, u2 -> WAITLISTED.
		cap1 := do(u1, http.MethodPost, "/v1/tekron/events/"+evCapID.String()+"/register", `{}`)
		if cap1.Code != http.StatusCreated && cap1.Code != http.StatusOK {
			t.Fatalf("cap1 register: got %d %s", cap1.Code, cap1.Body.String())
		}
		cap2 := do(u2, http.MethodPost, "/v1/tekron/events/"+evCapID.String()+"/register", `{}`)
		if cap2.Code != http.StatusCreated && cap2.Code != http.StatusOK {
			t.Fatalf("cap2 register: got %d %s", cap2.Code, cap2.Body.String())
		}
		var cap2Body struct {
			Status string `json:"status"`
		}
		_ = json.Unmarshal(cap2.Body.Bytes(), &cap2Body)
		if cap2Body.Status != "WAITLISTED" {
			t.Fatalf("expected u2 WAITLISTED on full event, got %q (%s)", cap2Body.Status, cap2.Body.String())
		}

		// 10. Real application job enqueue via sqlc.EnqueueJob under nst_app (blind INSERT, zero SELECT).
		err = database.WithSystemTx(ctx, appPool, func(_ pgx.Tx, q *sqlc.Queries) error {
			payload, _ := json.Marshal(map[string]any{"eventId": evID, "userId": u1, "category": "BOOKING_CONFIRMED", "to": "test@example.com"})
			return q.EnqueueJob(ctx, sqlc.EnqueueJobParams{
				Kind:    "email.send",
				Payload: string(payload),
				RunAt:   time.Now().UTC(),
			})
		})
		if err != nil {
			t.Fatalf("appPool sqlc.EnqueueJob failed under nst_app: %v", err)
		}
		var enqJobID uuid.UUID
		if err := adminPool.QueryRow(ctx, `SELECT id FROM jobs WHERE kind = 'email.send' AND payload::text LIKE '%' || $1 || '%' ORDER BY created_at DESC LIMIT 1`, evID.String()).Scan(&enqJobID); err != nil {
			t.Fatalf("admin lookup of enqueued job failed: %v", err)
		}
		disposableJobIDs = append(disposableJobIDs, enqJobID)

		// Verify nst_app cannot SELECT/UPDATE/DELETE jobs.
		if _, err := appRawPool.Exec(ctx, `SELECT id FROM jobs LIMIT 1`); err == nil {
			t.Fatalf("expected nst_app SELECT on jobs to be denied")
		}
		if _, err := appRawPool.Exec(ctx, `DELETE FROM jobs WHERE id = $1`, enqJobID); err == nil {
			t.Fatalf("expected nst_app DELETE on jobs to be denied")
		}
	})

	// --- SECTION 4: RLS & POOL-REUSE ISOLATION ---
	t.Run("RLS_ParticipantIsolationAndPoolReuse", func(t *testing.T) {
		// Force u1 context on MaxConns=1 pool, then verify no leak into next tx.
		if err := database.WithUserContextTx(ctx, appPool, u1, func(tx pgx.Tx, _ *sqlc.Queries) error {
			var cur string
			if err := tx.QueryRow(ctx, `SELECT current_setting('app.user_id', true)`).Scan(&cur); err != nil {
				return err
			}
			if cur != u1.String() {
				t.Fatalf("expected app.user_id=%s inside u1 tx, got %q", u1, cur)
			}
			// u1 should NOT see u2's registration on evCapID via RLS-scoped query.
			var count int
			if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM event_registrations WHERE event_id = $1 AND user_id = $2`, evCapID, u2).Scan(&count); err != nil {
				return err
			}
			if count != 0 {
				t.Fatalf("RLS leak: u1 saw %d registration rows belonging to u2", count)
			}
			return nil
		}); err != nil {
			t.Fatalf("u1 tx failed: %v", err)
		}

		// Rolled-back u1 tx must not leak context.
		_ = database.WithUserContextTx(ctx, appPool, u1, func(_ pgx.Tx, _ *sqlc.Queries) error {
			return errors.New("intentional rollback")
		})

		// Next tx on SAME MaxConns=1 connection must see empty app.user_id.
		if err := database.WithSystemTx(ctx, appPool, func(tx pgx.Tx, _ *sqlc.Queries) error {
			var cur string
			if err := tx.QueryRow(ctx, `SELECT COALESCE(current_setting('app.user_id', true), '')`).Scan(&cur); err != nil {
				return err
			}
			if cur != "" {
				t.Fatalf("context leak across pool reuse! got app.user_id=%q", cur)
			}
			return nil
		}); err != nil {
			t.Fatalf("post-rollback pool reuse tx failed: %v", err)
		}
	})

	// --- SECTION 3: WORKER ACCEPTANCE UNDER nst_worker ---
	t.Run("Worker_HandlersRetryPermanentStaleLease", func(t *testing.T) {
		// Seed a disposable PAID registration + payment for refund handler test.
		if _, err := adminPool.Exec(ctx, `
			INSERT INTO event_registrations (id, event_id, user_id, registration_status, registered_at)
			VALUES ($1, $2, $3, 'CANCELLED', NOW())
		`, refundRegID, evID, u2); err != nil {
			t.Fatalf("seed refund reg: %v", err)
		}
		if _, err := adminPool.Exec(ctx, `
			INSERT INTO payments (id, registration_id, amount_paise, gateway, gateway_order_id, gateway_payment_id, idempotency_key, status, is_test)
			VALUES ($1, $2, 50000, 'fake', $3, $4, $5, 'REFUND_PENDING',true)
		`, payID, refundRegID, "order_"+payID.String()[:8], "pay_"+payID.String()[:8], "idem_"+payID.String()); err != nil {
			t.Fatalf("seed payment: %v", err)
		}

		// Cancel u1's registration on evCapID so waitlist.promote promotes u2.
		if _, err := adminPool.Exec(ctx, `
			UPDATE event_registrations SET registration_status = 'CANCELLED'
			WHERE event_id = $1 AND user_id = $2
		`, evCapID, u1); err != nil {
			t.Fatalf("cancel cap1 reg: %v", err)
		}

		enqueue := func(kind string, payload map[string]any, status string, lockedAgo time.Duration) uuid.UUID {
			raw, _ := json.Marshal(payload)
			var jid uuid.UUID
			if status == "RUNNING" {
				if err := adminPool.QueryRow(ctx, `
					INSERT INTO jobs (kind, payload, status, run_at, attempts, locked_at)
					VALUES ($1, $2::text::jsonb, 'RUNNING', NOW() - INTERVAL '1 minute', 1, NOW() - $3::interval)
					RETURNING id
				`, kind, string(raw), lockedAgo.String()).Scan(&jid); err != nil {
					t.Fatalf("seed stale RUNNING job %s: %v", kind, err)
				}
			} else {
				err := database.WithSystemTx(ctx, appPool, func(tx pgx.Tx, q *sqlc.Queries) error {
					var due time.Time
					if err := tx.QueryRow(ctx, "SELECT now()-interval '1 second'").Scan(&due); err != nil {
						return err
					}
					return q.EnqueueJob(ctx, sqlc.EnqueueJobParams{
						Kind:    kind,
						Payload: string(raw),
						RunAt:   due,
					})
				})
				if err != nil {
					t.Fatalf("enqueue %s via nst_app: %v", kind, err)
				}
				if err := adminPool.QueryRow(ctx, `SELECT id FROM jobs WHERE kind = $1 AND payload::text = $2::text::jsonb::text ORDER BY created_at DESC LIMIT 1`, kind, string(raw)).Scan(&jid); err != nil {
					t.Fatalf("admin lookup of %s job: %v", kind, err)
				}
			}
			disposableJobIDs = append(disposableJobIDs, jid)
			return jid
		}

		// 1. Successful email.send (enqueued by nst_app, processed by nst_worker).
		emailJobID := enqueue("email.send", map[string]any{
			"eventId":        evID.String(),
			"registrationId": refundRegID.String(),
			"userId":         u2.String(),
			"category":       "BOOKING_CONFIRMED",
			"to":             "u2-acc@example.com",
		}, "PENDING", 0)
		// 2. Successful payment.refund via FakeGateway.
		refundJobID := enqueue("payment.refund", map[string]any{
			"paymentId": payID.String(),
			"reason":    "acceptance test",
		}, "PENDING", 0)
		// 3. Successful waitlist.promote.
		wlJobID := enqueue("waitlist.promote", map[string]any{
			"eventId": evCapID.String(),
		}, "PENDING", 0)
		// 4. Permanent job failure (non-existent payment ID -> pgx.ErrNoRows -> terminal FAILED at attempts=1).
		permJobID := enqueue("payment.refund", map[string]any{
			"paymentId": uuid.New().String(),
			"reason":    "permanent missing payment",
		}, "PENDING", 0)
		// 5. Stale RUNNING lease recovery (locked_at > 5m ago).
		staleJobID := enqueue("email.send", map[string]any{
			"eventId":        evID.String(),
			"registrationId": refundRegID.String(),
			"userId":         u2.String(),
			"category":       "BOOKING_CONFIRMED",
			"to":             "u2-stale@example.com",
		}, "RUNNING", 10*time.Minute)

		logger := slog.New(slog.NewTextHandler(io.Discard, nil))
		w := worker.New(config.WorkerConfig{WorkerMaxRetries: 4}, workerPool, logger)
		fakeMailer := &mailer.FakeMailer{}
		// A full 20-job claim can contain no work from this fixture. Exercise
		// that ordering and bound the number of polls without arbitrary sleeps.
		if _, err := adminPool.Exec(ctx, `INSERT INTO jobs(kind,payload,run_at)
          SELECT 'email.send',jsonb_build_object('eventId',$1::uuid,'category','BOOKING_CONFIRMED',
          'registrationId',$2::uuid,'idempotencyKey','backlog-'||i||$1::text),now()-interval '10 minutes'
          FROM generate_series(1,25) AS i`, evID, refundRegID); err != nil {
			t.Fatal(err)
		}
		runUntilAttempted := func(m mailer.Mailer, ids ...uuid.UUID) {
			t.Helper()
			keys := make([]string, len(ids))
			for i, id := range ids {
				keys[i] = id.String()
			}
			for range 8 {
				w.ProcessTekronJobsWithDeps(ctx, payment.FakeGateway{}, m)
				var attempted int
				if err := adminPool.QueryRow(ctx, `SELECT count(*) FROM jobs WHERE id=ANY($1::text[]::uuid[]) AND attempts>0 AND status<>'RUNNING'`, keys).Scan(&attempted); err != nil {
					t.Fatal(err)
				}
				if attempted == len(ids) {
					return
				}
			}
			t.Fatal("worker did not process all fixture jobs in eight polls")
		}
		runUntilAttempted(fakeMailer, emailJobID, refundJobID, wlJobID, permJobID, staleJobID)

		checkJob := func(id uuid.UUID, wantStatus string) (string, int) {
			var st string
			var att int
			var lastErr *string
			if err := adminPool.QueryRow(ctx, `SELECT status::text, attempts, last_error FROM jobs WHERE id = $1`, id).Scan(&st, &att, &lastErr); err != nil {
				t.Fatalf("read job %s: %v", id, err)
			}
			if st != wantStatus {
				msg := ""
				if lastErr != nil {
					msg = *lastErr
				}
				t.Fatalf("job %s: want status=%s, got %s (attempts=%d, last_error=%q)", id, wantStatus, st, att, msg)
			}
			return st, att
		}
		_, a1 := checkJob(emailJobID, "DONE")
		_, a2 := checkJob(refundJobID, "DONE")
		_, a3 := checkJob(wlJobID, "DONE")
		_, a4 := checkJob(permJobID, "FAILED")
		_, a5 := checkJob(staleJobID, "DONE")
		if a4 != 1 {
			t.Fatalf("permanent failure expected attempts=1, got %d", a4)
		}
		t.Logf("Jobs executed by nst_worker: email=%d refund=%d waitlist=%d perm_failed=%d(att=1) stale_recovered=%d",
			a1, a2, a3, a4, a5)

		// Verify business-state commits.
		var payStatus string
		if err := adminPool.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1`, payID).Scan(&payStatus); err != nil {
			t.Fatalf("check payment status: %v", err)
		}
		if payStatus != "REFUNDED" {
			t.Fatalf("expected payment REFUNDED, got %s", payStatus)
		}
		var u2Status string
		if err := adminPool.QueryRow(ctx, `SELECT registration_status::text FROM event_registrations WHERE event_id = $1 AND user_id = $2`, evCapID, u2).Scan(&u2Status); err != nil {
			t.Fatalf("check promoted reg: %v", err)
		}
		if u2Status != "REGISTERED" {
			t.Fatalf("expected u2 promoted to REGISTERED, got %s", u2Status)
		}

		// 6. Retryable failure (transient mailer error -> remains PENDING with incremented attempts).
		retryJobID := enqueue("email.send", map[string]any{
			"eventId":        evID.String(),
			"registrationId": refundRegID.String(),
			"userId":         u2.String(),
			"category":       "PAYMENT_RECEIPT",
			"to":             "u2-retry@example.com",
		}, "PENDING", 0)
		runUntilAttempted(&transientFailMailer{}, retryJobID)
		st, att := checkJob(retryJobID, "PENDING")
		if att < 1 {
			t.Fatalf("retryable failure expected attempts>=1, got %d (status=%s)", att, st)
		}
		t.Logf("Retryable failure verified: status=%s attempts=%d", st, att)

		// Verify nst_worker cannot DELETE jobs.
		if _, err := workerPool.Exec(ctx, `DELETE FROM jobs WHERE id = $1`, retryJobID); err == nil {
			t.Fatalf("expected nst_worker DELETE on jobs to be denied")
		}
	})
}
