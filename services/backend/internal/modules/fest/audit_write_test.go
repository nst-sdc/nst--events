package fest

import (
	"errors"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"os"
	"testing"
)

func TestAuditWriteRollback(t *testing.T) {
	dsn := os.Getenv("ADMIN_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires test database")
	}
	ctx := t.Context()
	db, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close(ctx) }()
	// Temporary tables keep the injected constraint local to this connection.
	if _, err = db.Exec(ctx, `CREATE TEMP TABLE audit_logs (actor_id uuid,action text CHECK(false),entity_type text,entity_id uuid,previous_state jsonb,new_state jsonb,ip_address text);
      CREATE TEMP TABLE event_fixture(title text)`); err != nil {
		t.Fatal(err)
	}
	err = pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "INSERT INTO event_fixture VALUES ('test')"); err != nil {
			return err
		}
		return writeAuditLog(ctx, tx, uuid.New(), uuid.New(), "EVENT_CREATE", nil, "test", "localhost")
	})
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "23514" {
		t.Fatalf("expected audit insert failure: %v", err)
	}
	var n int
	if err := db.QueryRow(ctx, "SELECT count(*) FROM event_fixture").Scan(&n); err != nil || n != 0 {
		t.Fatalf("event write not rolled back: %d %v", n, err)
	}
}
