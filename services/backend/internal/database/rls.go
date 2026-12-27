package database

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
)

// ErrInvalidUserContext is returned when WithUserContext is called with uuid.Nil.
var ErrInvalidUserContext = errors.New("database: valid non-nil user ID is required for WithUserContext")

const rollbackTimeout = 2 * time.Second

// WithUserContext executes fn inside a PostgreSQL transaction with transaction-local
// app.user_id set via set_config('app.user_id', $1, true) (is_local = true).
// Safe under PgBouncer transaction pooling: guarantees rollback on error, cancellation, or panic.
func WithUserContext(ctx context.Context, pool *AppPool, userID uuid.UUID, fn func(q *sqlc.Queries) error) error {
	return WithUserContextTx(ctx, pool, userID, func(_ pgx.Tx, q *sqlc.Queries) error {
		return fn(q)
	})
}

// WithUserContextTx executes fn inside a PostgreSQL transaction with transaction-local
// app.user_id set via set_config('app.user_id', $1, true) (is_local = true), exposing both tx and sqlc Queries.
// Safe under PgBouncer transaction pooling: guarantees rollback on error, cancellation, or panic.
func WithUserContextTx(ctx context.Context, pool *AppPool, userID uuid.UUID, fn func(tx pgx.Tx, q *sqlc.Queries) error) error {
	return withUserContextTxOptions(ctx, pool, userID, pgx.TxOptions{}, fn)
}

// WithUserContextReadOnlyTx executes fn inside a REPEATABLE READ READ ONLY PostgreSQL transaction
// with transaction-local app.user_id set via set_config('app.user_id', $1, true).
func WithUserContextReadOnlyTx(ctx context.Context, pool *AppPool, userID uuid.UUID, fn func(tx pgx.Tx, q *sqlc.Queries) error) error {
	return withUserContextTxOptions(ctx, pool, userID, pgx.TxOptions{
		IsoLevel:   pgx.RepeatableRead,
		AccessMode: pgx.ReadOnly,
	}, fn)
}

func withUserContextTxOptions(ctx context.Context, pool *AppPool, userID uuid.UUID, opts pgx.TxOptions, fn func(tx pgx.Tx, q *sqlc.Queries) error) (result error) {
	if pool == nil || pool.pool == nil {
		return errors.New("database: AppPool is not initialized")
	}
	if userID == uuid.Nil {
		return ErrInvalidUserContext
	}
	if fn == nil {
		return errors.New("database: callback function is required")
	}

	tx, err := pool.pool.BeginTx(ctx, opts)
	if err != nil {
		return fmt.Errorf("database: begin user-context tx: %w", err)
	}

	committed := false
	defer func() {
		if !committed {
			rbCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), rollbackTimeout)
			defer cancel()
			if err := tx.Rollback(rbCtx); err != nil && !errors.Is(err, pgx.ErrTxClosed) {
				result = errors.Join(result, fmt.Errorf("database: rollback: %w", err))
			}
		}
	}()

	if _, err := tx.Exec(ctx, "SELECT set_config('app.user_id', $1, true), set_config('statement_timeout', '10000', true), set_config('lock_timeout', '3000', true), set_config('idle_in_transaction_session_timeout', '10000', true)", userID.String()); err != nil {
		return fmt.Errorf("database: set transaction-local user context: %w", err)
	}

	q := sqlc.New(tx)
	if err := fn(tx, q); err != nil {
		return err
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("database: commit user-context tx: %w", err)
	}
	committed = true
	return nil
}

// WithSystemTx runs fn inside an explicit system-level transaction with an empty transaction-local identity.
// Reserved strictly for non-user-scoped infrastructure or SECURITY DEFINER pre-auth flows.
func WithSystemTx(ctx context.Context, pool *AppPool, fn func(tx pgx.Tx, q *sqlc.Queries) error) (result error) {
	if pool == nil || pool.pool == nil {
		return errors.New("database: AppPool is not initialized")
	}
	if fn == nil {
		return errors.New("database: callback function is required")
	}

	tx, err := pool.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("database: begin system tx: %w", err)
	}

	committed := false
	defer func() {
		if !committed {
			rbCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), rollbackTimeout)
			defer cancel()
			if err := tx.Rollback(rbCtx); err != nil && !errors.Is(err, pgx.ErrTxClosed) {
				result = errors.Join(result, fmt.Errorf("database: rollback: %w", err))
			}
		}
	}()

	if _, err := tx.Exec(ctx, "SELECT set_config('app.user_id', '', true)"); err != nil {
		return fmt.Errorf("database: clear system identity: %w", err)
	}
	q := sqlc.New(tx)
	if err := fn(tx, q); err != nil {
		return err
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("database: commit system tx: %w", err)
	}
	committed = true
	return nil
}

// RequireClubSessionGuard prevents startup against an incomplete club rollout.
func (p *AppPool) RequireClubSessionGuard(ctx context.Context) error {
	return WithSystemTx(ctx, p, func(_ pgx.Tx, q *sqlc.Queries) error {
		return q.RequireClubSessionGuard(ctx)
	})
}
