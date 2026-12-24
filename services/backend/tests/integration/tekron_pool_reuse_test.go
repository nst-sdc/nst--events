package integration

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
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
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/payment"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/tekronreg"
)

// Hold only the synthetic payment row. Observing the blocked transaction gives
// the actual Postgres backend PID even when the client speaks to PgBouncer.
func checkWebhookReuse(ctx context.Context, t *testing.T, admin, worker *pgxpool.Pool, payID, participant uuid.UUID, body string, want int) {
	t.Helper()
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	cfg := database.DefaultConfig(os.Getenv("DATABASE_URL"), "")
	cfg.MaxConns, cfg.MinConns = 1, 0
	mode, err := database.ParseQueryExecMode(os.Getenv("DB_QUERY_EXEC_MODE"))
	if err != nil {
		t.Fatal(err)
	}
	cfg.QueryExecMode = mode
	app, err := database.NewAppPool(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	const secret = "local-fixture-webhook"
	routes := chi.NewRouter()
	runtime := config.Config{PaymentsMode: "test", PaymentWebhookSecret: secret}
	routes.Route("/v1", func(r chi.Router) {
		authn := func(next http.Handler) http.Handler { return next }
		payment.NewHandler(app, runtime, payment.FakeGateway{WebhookSecret: secret}).MountRoutes(r, authn)
		tekronreg.NewHandler(app, runtime).MountRoutes(r, authn, authn)
	})
	hold, err := admin.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		rbCtx, stop := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
		defer stop()
		if err := hold.Rollback(rbCtx); err != nil && !errors.Is(err, pgx.ErrTxClosed) {
			t.Error(err)
		}
	}()
	var blocker int
	if err := hold.QueryRow(ctx, "SELECT pg_backend_pid() FROM payments WHERE id=$1 FOR UPDATE", payID).Scan(&blocker); err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/webhooks/payments", bytes.NewBufferString(body))
	request.Header.Set("X-Gateway-Signature", signFake(secret, body))
	result := make(chan int, 1)
	go func() {
		rec := httptest.NewRecorder()
		routes.ServeHTTP(rec, request)
		result <- rec.Code
	}()
	var pid int
	tick := time.NewTicker(10 * time.Millisecond)
	defer tick.Stop()
	for pid == 0 {
		select {
		case code := <-result:
			t.Fatalf("webhook returned %d before locking payment", code)
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		case <-tick.C:
			if err := admin.QueryRow(ctx, "SELECT coalesce(max(pid),0) FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))", blocker).Scan(&pid); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := hold.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	select {
	case code := <-result:
		if code != want {
			t.Fatalf("webhook status %d want %d", code, want)
		}
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	if err := database.WithUserContextReadOnlyTx(ctx, app, participant, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var actual int
		var clean bool
		if err := tx.QueryRow(ctx, `SELECT pg_backend_pid(),current_user='nst_app' AND coalesce(current_setting('app.global_role',true),'')='' AND public.current_user_id()=$1 AND NOT EXISTS(SELECT 1 FROM payments WHERE id=$2)`, participant, payID).Scan(&actual, &clean); err != nil {
			return err
		}
		if !clean || actual != pid {
			return fmt.Errorf("participant after %d: clean=%v same postgres backend=%v", want, clean, actual == pid)
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	userReq := httptest.NewRequestWithContext(middleware.WithAuthenticatedUserID(ctx, participant), http.MethodGet, "/v1/tekron/me/registrations", nil)
	userResp := httptest.NewRecorder()
	routes.ServeHTTP(userResp, userReq)
	if userResp.Code != http.StatusOK {
		t.Fatalf("participant request after webhook: %d", userResp.Code)
	}
	var clean bool
	if err := worker.QueryRow(ctx, `SELECT current_user='nst_worker' AND coalesce(current_setting('app.global_role',true),'')='' AND public.current_user_id() IS NULL`).Scan(&clean); err != nil || !clean {
		t.Fatalf("worker context clean=%v err=%v", clean, err)
	}
}
