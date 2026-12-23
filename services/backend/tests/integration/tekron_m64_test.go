package integration

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func TestM64TransactionIdentity(t *testing.T) {
	mode := pgx.QueryExecModeExec
	if os.Getenv("DB_QUERY_EXEC_MODE") == "simple_protocol" {
		mode = pgx.QueryExecModeSimpleProtocol
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	for _, key := range []string{"DATABASE_URL", "WORKER_DATABASE_URL"} {
		pool := openPoolForEnv(t, key, mode)
		conn, err := pool.Acquire(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Release()
		rollback := errors.New("intentional rollback")
		for _, end := range []error{nil, rollback} {
			id := uuid.NewString()
			err = pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
				if _, err := tx.Exec(ctx, "SELECT set_config('app.user_id',$1,true)", id); err != nil {
					return fmt.Errorf("set identity: %w", err)
				}
				var ok bool
				if err := tx.QueryRow(ctx, "SELECT public.current_user_id()::text=$1", id).Scan(&ok); err != nil {
					return fmt.Errorf("read identity: %w", err)
				}
				if !ok {
					return errors.New("wrong local identity")
				}
				if key == "WORKER_DATABASE_URL" {
					if err := tx.QueryRow(ctx, "SELECT NOT EXISTS(SELECT FROM payments) AND NOT EXISTS(SELECT FROM event_registrations)").Scan(&ok); err != nil {
						return fmt.Errorf("check scope: %w", err)
					}
					if !ok {
						return errors.New("identity alone exposed worker rows")
					}
				} else {
					if _, err := tx.Exec(ctx, "SELECT public.is_published_result_winner(public.current_user_id())"); err != nil {
						return fmt.Errorf("application helper: %w", err)
					}
				}
				return end
			})
			if !errors.Is(err, end) {
				t.Fatalf("%s transaction: %v", key, err)
			}
			var isCleared bool
			if err := conn.QueryRow(ctx, "SELECT public.current_user_id() IS NULL").Scan(&isCleared); err != nil || !isCleared {
				t.Fatalf("%s leaked identity or failed lookup: %v", key, err)
			}
		}
	}
}
