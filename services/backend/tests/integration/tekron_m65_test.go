package integration

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/notifications"
)

func m65Mode() pgx.QueryExecMode {
	if os.Getenv("DB_QUERY_EXEC_MODE") == "simple_protocol" {
		return pgx.QueryExecModeSimpleProtocol
	}
	return pgx.QueryExecModeExec
}

// Inject a client-side restore failure after a real insert, leaving PostgreSQL
// able to roll back the savepoint independently of the original error.
type failRestoreTx struct {
	pgx.Tx
	caller  string
	failure error
}

func (tx failRestoreTx) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	if strings.Contains(sql, "set_config('app.user_id'") && len(args) == 1 && args[0] == tx.caller {
		return pgconn.CommandTag{}, tx.failure
	}
	return tx.Tx.Exec(ctx, sql, args...)
}

func TestM65EnqueueIdentity(t *testing.T) {
	admin := openTekronFixturePool(t)
	app := openPoolForEnv(t, "DATABASE_URL", m65Mode())
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	recipient := uuid.New()
	if _, err := admin.Exec(ctx, `INSERT INTO users(id,google_sub,email,full_name) VALUES ($1,$2,$3,'Test recipient')`, recipient, recipient.String(), recipient.String()+"@example.invalid"); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, err := admin.Exec(ctx, "DELETE FROM users WHERE id=$1", recipient); err != nil {
			t.Error(err)
		}
	}()
	conn, err := app.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	for _, caller := range []string{uuid.NewString(), ""} {
		rollback := errors.New("rollback fixture")
		err := pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, "SELECT set_config('app.user_id',$1,true)", caller); err != nil {
				return err
			}
			check := func() error {
				var got string
				if err := tx.QueryRow(ctx, "SELECT coalesce(public.current_user_id()::text,'')").Scan(&got); err != nil {
					return err
				}
				if got != caller {
					return errors.New("caller identity changed")
				}
				return nil
			}
			p := notifications.EnqueueParams{UserID: recipient, Type: "EVENT_REMINDER", Title: "Test", Body: "Synthetic", IdempotencyString: uuid.NewString(), PreferenceGate: "push_enabled"}
			for range 2 {
				if err := notifications.Enqueue(ctx, tx, p); err != nil {
					return fmt.Errorf("enqueue: %w", err)
				}
				if err := check(); err != nil {
					return err
				}
			}
			p.UserID = uuid.New()
			var dbErr *pgconn.PgError
			if err := notifications.Enqueue(ctx, tx, p); !errors.As(err, &dbErr) || dbErr.Code != "23503" {
				return fmt.Errorf("expected foreign key error, got %w", err)
			}
			if err := check(); err != nil {
				return err
			}
			p.UserID = recipient
			p.IdempotencyString = uuid.NewString()
			fail := errors.New("restore failed")
			if err := notifications.Enqueue(ctx, failRestoreTx{tx, caller, fail}, p); !errors.Is(err, fail) {
				return fmt.Errorf("missing restore failure: %w", err)
			}
			if err := check(); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, "SELECT set_config('app.user_id',$1,true)", recipient.String()); err != nil {
				return err
			}
			var count int
			if err := tx.QueryRow(ctx, "SELECT count(*) FROM notifications WHERE user_id=$1", recipient).Scan(&count); err != nil {
				return err
			}
			if count != 1 {
				return fmt.Errorf("expected one notification after savepoint rollback, got %d", count)
			}
			return rollback
		})
		if !errors.Is(err, rollback) {
			t.Fatal(err)
		}
		var clean bool
		if err := conn.QueryRow(ctx, "SELECT public.current_user_id() IS NULL").Scan(&clean); err != nil || !clean {
			t.Fatalf("outer rollback failed: %v", err)
		}
	}
}

func TestM65WorkerOwnership(t *testing.T) {
	admin := openTekronFixturePool(t)
	key := "WORKER_DATABASE_URL"
	if os.Getenv("TEKRON_TEST_POOLED_WORKER_URL") != "" {
		key = "TEKRON_TEST_POOLED_WORKER_URL"
	}
	pool := openPoolForEnv(t, key, m65Mode())
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	owner, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer owner.Release()
	other, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer other.Release()
	job, token, event := uuid.New(), uuid.New(), uuid.New()
	if _, err := admin.Exec(ctx, `INSERT INTO jobs(id,kind,payload,status,attempts,locked_at,lease_token)
 VALUES($1,'waitlist.promote',jsonb_build_object('eventId',$2::uuid),'RUNNING',1,now(),$3)`, job, event, token); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, err := admin.Exec(ctx, "DELETE FROM jobs WHERE id=$1", job); err != nil {
			t.Error(err)
		}
	}()
	const bind = "SELECT public.bind_tekron_job($1,$2,$3)"
	denied := func(err error) {
		t.Helper()
		var dbErr *pgconn.PgError
		if !errors.As(err, &dbErr) || dbErr.Code != "42501" {
			t.Fatalf("expected denial, got %v", err)
		}
	}
	rollback := errors.New("rollback owner")
	err = pgx.BeginFunc(ctx, owner, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, bind, pgx.QueryExecModeExec, job, 1, token); err != nil {
			return err
		}
		var target string
		if err := tx.QueryRow(ctx, "SELECT public.worker_target('waitlist.promote','eventId')").Scan(&target); err != nil {
			return err
		}
		if target != event.String() {
			return errors.New("wrong event")
		}
		// The other backend knows the job ID and attempt but has no lease.
		if err := pgx.BeginFunc(ctx, other, func(tx2 pgx.Tx) error {
			if _, err := tx2.Exec(ctx, "SELECT set_config('app.worker_claim',$1,true)", job.String()+"/1"); err != nil {
				return err
			}
			var hidden bool
			if err := tx2.QueryRow(ctx, "SELECT public.worker_target('waitlist.promote','eventId') IS NULL").Scan(&hidden); err != nil {
				return err
			}
			if !hidden {
				return errors.New("scope crossed workers")
			}
			return nil
		}); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "SELECT public.finish_tekron_job('DONE','')"); err != nil {
			return err
		}
		return rollback
	})
	if !errors.Is(err, rollback) {
		t.Fatal(err)
	}
	var isCleared bool
	if err := owner.QueryRow(ctx, "SELECT coalesce(current_setting('app.worker_token',true),'')='' AND public.worker_target('waitlist.promote','eventId') IS NULL").Scan(&isCleared); err != nil || !isCleared {
		t.Fatalf("lease leaked after rollback: %v", err)
	}
	_, err = other.Exec(ctx, bind, pgx.QueryExecModeExec, job, 1, uuid.New())
	denied(err)
	if _, err := admin.Exec(ctx, "UPDATE jobs SET locked_at=now()-interval '6 minutes' WHERE id=$1", job); err != nil {
		t.Fatal(err)
	}
	_, err = owner.Exec(ctx, bind, pgx.QueryExecModeExec, job, 1, token)
	denied(err)
	replacement := uuid.New()
	if _, err := admin.Exec(ctx, "UPDATE jobs SET locked_at=now(),attempts=2,lease_token=$2 WHERE id=$1", job, replacement); err != nil {
		t.Fatal(err)
	}
	_, err = owner.Exec(ctx, bind, pgx.QueryExecModeExec, job, 2, token)
	denied(err)
	if err := pgx.BeginFunc(ctx, other, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, bind, pgx.QueryExecModeExec, job, 2, replacement); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, "SELECT public.finish_tekron_job('DONE','')")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	_, err = other.Exec(ctx, bind, pgx.QueryExecModeExec, job, 2, replacement)
	denied(err)
}
