package notifications

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// EnqueueParams mirrors @nst/shared enqueueNotification parameters.
type EnqueueParams struct {
	UserID            uuid.UUID
	Type              string
	Title             string
	Body              string
	Metadata          map[string]any
	PreferenceGate    string // "bypass", "push_enabled", "club_announcements", "event_reminders", "attendance_alerts"
	Priority          string // "NORMAL" or "HIGH"
	IdempotencyString string
}

// Enqueue inserts an idempotent notification and optional push job, preserving/restoring app.user_id.
func Enqueue(ctx context.Context, tx pgx.Tx, p EnqueueParams) error {
	if p.UserID == uuid.Nil {
		return errors.New("notifications: recipient userID is required")
	}
	if p.Priority == "" {
		p.Priority = "NORMAL"
	}
	metaJSON := "{}"
	if p.Metadata != nil {
		raw, err := json.Marshal(p.Metadata)
		if err != nil {
			return fmt.Errorf("notifications: marshal metadata: %w", err)
		}
		metaJSON = string(raw)
	}

	return withRecipient(ctx, tx, p.UserID, func() error {
		return insertNotification(ctx, tx, p, metaJSON)
	})
}

// Restore before releasing the savepoint. PostgreSQL also rolls back SET LOCAL
// on failure, even when the recipient statement aborted the subtransaction.
func withRecipient(ctx context.Context, tx pgx.Tx, recipient uuid.UUID, fn func() error) (err error) {
	var caller string
	if err := tx.QueryRow(ctx, "SELECT coalesce(current_setting('app.user_id', true), '')").Scan(&caller); err != nil {
		return fmt.Errorf("notifications: capture caller: %w", err)
	}
	if _, err := tx.Exec(ctx, "SAVEPOINT nst_enqueue_notif"); err != nil {
		return fmt.Errorf("notifications: save caller context: %w", err)
	}
	released := false
	defer func() {
		if released {
			return
		}
		cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
		defer cancel()
		if _, rbErr := tx.Exec(cleanup, "ROLLBACK TO SAVEPOINT nst_enqueue_notif"); rbErr != nil {
			err = errors.Join(err, fmt.Errorf("notifications: rollback recipient: %w", rbErr))
			// Do not allow continued use with an unknown effective identity.
			if closeErr := tx.Conn().Close(cleanup); closeErr != nil {
				err = errors.Join(err, fmt.Errorf("notifications: discard connection: %w", closeErr))
			}
			return
		}
		if _, releaseErr := tx.Exec(cleanup, "RELEASE SAVEPOINT nst_enqueue_notif"); releaseErr != nil {
			err = errors.Join(err, fmt.Errorf("notifications: release rolled-back savepoint: %w", releaseErr))
		}
	}()
	const setIdentity = "SELECT set_config('app.user_id', $1, true)"
	if _, err := tx.Exec(ctx, setIdentity, recipient.String()); err != nil {
		return fmt.Errorf("notifications: set recipient: %w", err)
	}
	if err := fn(); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, setIdentity, caller); err != nil {
		return fmt.Errorf("notifications: restore caller: %w", err)
	}
	if _, err := tx.Exec(ctx, "RELEASE SAVEPOINT nst_enqueue_notif"); err != nil {
		return fmt.Errorf("notifications: release recipient savepoint: %w", err)
	}
	released = true
	return nil
}

func insertNotification(ctx context.Context, tx pgx.Tx, p EnqueueParams, metaJSON string) error {
	pushEnabled := true
	if p.PreferenceGate != "bypass" && p.PreferenceGate != "" {
		var pEnabled, eRem, cAnn, aAlt bool
		err := tx.QueryRow(
			ctx,
			"SELECT push_enabled, event_reminders, club_announcements, attendance_alerts FROM notification_preferences WHERE user_id = $1 LIMIT 1",
			p.UserID,
		).Scan(&pEnabled, &eRem, &cAnn, &aAlt)
		if err == nil {
			if !pEnabled {
				pushEnabled = false
			} else {
				switch p.PreferenceGate {
				case "club_announcements":
					pushEnabled = cAnn
				case "event_reminders":
					pushEnabled = eRem
				case "attendance_alerts":
					pushEnabled = aAlt
				case "push_enabled":
					pushEnabled = pEnabled
				}
			}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("notifications: read preferences: %w", err)
		}
	}

	scoped := p.IdempotencyString
	if !strings.Contains(scoped, p.UserID.String()) {
		scoped = p.UserID.String() + ":" + scoped
	}
	sum := sha256.Sum256([]byte(scoped))
	idemKey := hex.EncodeToString(sum[:])

	var notifID uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO notifications (id, user_id, title, body, type, metadata, idempotency_key, created_at)
		VALUES (gen_random_uuid(), $1, $2, $3, $4, $5::text::jsonb, $6, now())
		ON CONFLICT (idempotency_key) DO NOTHING
		RETURNING id
	`, p.UserID, p.Title, p.Body, p.Type, metaJSON, idemKey).Scan(&notifID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("notifications: insert: %w", err)
	}

	if notifID != uuid.Nil {
		if _, err := tx.Exec(ctx, `SELECT pg_notify('user_'||$1::text||'_notifications_live',
			json_build_object('type','NOTIFICATION_CREATED','notification',json_build_object('id',$2::text,'type',$3::text))::text)`, p.UserID.String(), notifID.String(), p.Type); err != nil {
			return fmt.Errorf("publish notification: %w", err)
		}
	}
	if notifID != uuid.Nil && pushEnabled {
		_, jErr := tx.Exec(ctx, `
			INSERT INTO notification_jobs (id, status, priority, payload, idempotency_key, available_at, updated_at)
			VALUES (gen_random_uuid(), 'PENDING', $1, jsonb_build_object('version',1,'job_type','SEND_PUSH',
				'notification_id',$2::text,'user_id',$4::text,'title',$5::text,'body',$6::text,'metadata',$7::text::jsonb,'notification_type',$8::text), $3, now(), now())
			ON CONFLICT (idempotency_key) DO NOTHING
		`, p.Priority, notifID.String(), "job:"+idemKey, p.UserID.String(), p.Title, p.Body, metaJSON, p.Type)
		if jErr != nil {
			return fmt.Errorf("notifications: enqueue push: %w", jErr)
		}
	}

	return nil
}
