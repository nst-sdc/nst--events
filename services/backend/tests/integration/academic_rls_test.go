//go:build integration

package integration

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func TestAcademicTablesRLSLeastPrivilege(t *testing.T) {
	ctx := context.Background()
	adminPool := openTekronFixturePool(t)
	appPool := openPoolForEnv(t, "DATABASE_URL", pgx.QueryExecModeSimpleProtocol)

	adminUser := uuid.New()
	studentUser := uuid.New()
	progID := uuid.New()
	batchID := uuid.New()
	code := "RLST" + uuid.NewString()[:4]

	t.Cleanup(func() {
		_, _ = adminPool.Exec(context.Background(), `DELETE FROM academic_batches WHERE id = $1`, batchID)
		_, _ = adminPool.Exec(context.Background(), `DELETE FROM academic_programs WHERE id = $1`, progID)
		_, _ = adminPool.Exec(context.Background(), `DELETE FROM users WHERE id = ANY($1)`, []uuid.UUID{adminUser, studentUser})
	})

	for _, u := range []struct {
		id   uuid.UUID
		role string
	}{
		{adminUser, "PLATFORM_ADMIN"},
		{studentUser, "STUDENT"},
	} {
		if _, err := adminPool.Exec(ctx, `
			INSERT INTO users (id, google_sub, email, full_name, global_role)
			VALUES ($1, $2, $3, 'RLS User', $4::"GlobalRole")
		`, u.id, "sub-"+u.id.String(), u.id.String()+"@rls.local", u.role); err != nil {
			t.Fatalf("seed user %s: %v", u.role, err)
		}
	}

	assertDenied := func(label string, err error) {
		t.Helper()
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != "42501" {
			t.Fatalf("%s: expected SQLSTATE 42501, got %v", label, err)
		}
	}

	// Non-admin STUDENT cannot INSERT into academic_programs.
	txErr := pgx.BeginFunc(ctx, appPool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.user_id', $1, true)`, studentUser.String()); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO academic_programs (id, name, code, updated_at) VALUES ($1, 'Hack', $2, now())`, progID, code)
		return err
	})
	assertDenied("student INSERT academic_programs", txErr)

	// PLATFORM_ADMIN can INSERT into academic_programs and academic_batches.
	if err := pgx.BeginFunc(ctx, appPool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.user_id', $1, true)`, adminUser.String()); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO academic_programs (id, name, code, updated_at) VALUES ($1, 'Valid Prog', $2, now())`, progID, code); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO academic_batches (id, program_id, admission_year, graduation_year, updated_at) VALUES ($1, $2, 2026, 2030, now())`, batchID, progID)
		return err
	}); err != nil {
		t.Fatalf("PLATFORM_ADMIN insert failed: %v", err)
	}

	// Non-admin STUDENT can SELECT public reference rows.
	var gotCode string
	if err := pgx.BeginFunc(ctx, appPool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.user_id', $1, true)`, studentUser.String()); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `SELECT code FROM academic_programs WHERE id = $1`, progID).Scan(&gotCode)
	}); err != nil || gotCode != code {
		t.Fatalf("student SELECT academic_programs: got %q err %v", gotCode, err)
	}

	// Non-admin STUDENT cannot UPDATE academic_programs or academic_batches.
	updProgErr := pgx.BeginFunc(ctx, appPool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.user_id', $1, true)`, studentUser.String()); err != nil {
			return err
		}
		ct, err := tx.Exec(ctx, `UPDATE academic_programs SET name = 'Tampered' WHERE id = $1`, progID)
		if err != nil {
			return err
		}
		if ct.RowsAffected() != 0 {
			t.Fatalf("student updated %d rows on academic_programs", ct.RowsAffected())
		}
		return nil
	})
	if updProgErr != nil {
		assertDenied("student UPDATE academic_programs", updProgErr)
	}

	// Even PLATFORM_ADMIN on nst_app cannot DELETE from academic_programs.
	delErr := pgx.BeginFunc(ctx, appPool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.user_id', $1, true)`, adminUser.String()); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `DELETE FROM academic_programs WHERE id = $1`, progID)
		return err
	})
	assertDenied("nst_app DELETE academic_programs", delErr)
}

