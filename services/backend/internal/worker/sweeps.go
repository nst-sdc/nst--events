package worker

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/notifications"
)

// RunFormReleaseSweep atomically claims newly released event forms and enqueues SYSTEM_ALERT notifications.
func RunFormReleaseSweep(ctx context.Context, qtxFactory func(context.Context, func(pgx.Tx, *sqlc.Queries) error) error, logger *slog.Logger) (int, error) {
	enqueued := 0
	err := qtxFactory(ctx, func(tx pgx.Tx, q *sqlc.Queries) error {
		forms, err := q.ClaimReleasedEventForms(ctx)
		if err != nil {
			return err
		}
		for _, form := range forms {
			if _, err := tx.Exec(ctx, `SELECT set_config('app.worker_claim','form/' || $1::uuid::text,true)`, form.EventID); err != nil {
				return fmt.Errorf("scope released form: %w", err)
			}
			users, uErr := q.ListRegisteredUsersForEvent(ctx, form.EventID)
			if uErr != nil {
				return uErr
			}
			for _, uid := range users {
				if nErr := notifications.Enqueue(ctx, tx, notifications.EnqueueParams{
					UserID:            uid,
					Type:              "SYSTEM_ALERT",
					Title:             "New Form Available",
					Body:              fmt.Sprintf(`The form %q is now available for you to fill out.`, form.Title),
					PreferenceGate:    "push_enabled",
					IdempotencyString: form.ID.String() + "_" + uid.String() + "_FORM_RELEASE",
					Metadata: map[string]any{
						"schema_version": 1,
						"routing": map[string]any{
							"target":   "EventForm",
							"fallback": "Home",
							"params":   map[string]any{"eventId": form.EventID.String(), "formId": form.ID.String()},
						},
						"entity_ids": map[string]any{"event_id": form.EventID.String()},
					},
				}); nErr != nil {
					if logger != nil {
						logger.WarnContext(ctx, "failed to enqueue form release notification", slog.String("form_id", form.ID.String()), slog.String("error", nErr.Error()))
					}
					continue
				}
				enqueued++
			}
		}
		return nil
	})
	return enqueued, err
}

// RunExpiredPaymentReservationCleanup deletes definitively expired payment_order_reservations
// rows that have no active hold, captured/confirmed payment, or uncertain submission.
func RunExpiredPaymentReservationCleanup(
	ctx context.Context,
	qtxFactory func(context.Context, func(pgx.Tx, *sqlc.Queries) error) error,
	ttlSeconds, batchSize int,
	logger *slog.Logger,
) (int, error) {
	if ttlSeconds <= 0 {
		ttlSeconds = 1800
	}
	if batchSize <= 0 {
		batchSize = 100
	}
	var cleaned int
	err := qtxFactory(ctx, func(tx pgx.Tx, _ *sqlc.Queries) error {
		return tx.QueryRow(ctx, `SELECT public.tekron_cleanup_expired_payment_reservations($1, $2)`, ttlSeconds, batchSize).Scan(&cleaned)
	})
	if err != nil {
		return 0, fmt.Errorf("cleanup expired payment reservations: %w", err)
	}
	if cleaned > 0 && logger != nil {
		logger.InfoContext(ctx, "expired payment reservations cleaned up", slog.Int("count", cleaned), slog.Int("ttl_seconds", ttlSeconds))
	}
	return cleaned, nil
}

// RunRateLimitOverridesPurge deletes expired rate_limit_overrides rows.
func RunRateLimitOverridesPurge(ctx context.Context, q *sqlc.Queries) (int64, error) {
	return q.PurgeExpiredRateLimitOverrides(ctx)
}

// RunAuthEventsRetention purges auth_events older than retentionDays in bounded batches (<= 10 x 500).
func RunAuthEventsRetention(ctx context.Context, q *sqlc.Queries, retentionDays int) (int64, error) {
	cutoff := time.Now().UTC().Add(-time.Duration(retentionDays) * 24 * time.Hour)
	var total int64
	const batchSize = int32(500)
	const maxBatches = 10
	for i := 0; i < maxBatches; i++ {
		n, err := q.PurgeExpiredAuthEventsBatch(ctx, sqlc.PurgeExpiredAuthEventsBatchParams{
			CreatedAt: cutoff,
			Limit:     batchSize,
		})
		if err != nil {
			return total, err
		}
		total += n
		if n < int64(batchSize) {
			break
		}
	}
	return total, nil
}

// RunNotificationJobsRetention purges COMPLETED/ARCHIVED notification_jobs older than retentionDays in bounded batches.
func RunNotificationJobsRetention(ctx context.Context, q *sqlc.Queries, retentionDays, batchSize int) (int64, error) {
	if batchSize <= 0 {
		batchSize = 500
	}
	cutoff := time.Now().UTC().Add(-time.Duration(retentionDays) * 24 * time.Hour)
	var total int64
	for {
		n, err := q.PurgeExpiredNotificationJobsBatch(ctx, sqlc.PurgeExpiredNotificationJobsBatchParams{
			UpdatedAt: cutoff,
			Limit:     int32(batchSize),
		})
		if err != nil {
			return total, err
		}
		total += n
		if n < int64(batchSize) {
			break
		}
	}
	return total, nil
}
