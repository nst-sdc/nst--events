package payment

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
)

func TestPaymentAndRegistrationDBHardening(t *testing.T) {
	pool := openPaymentTestPool(t)
	ctx := context.Background()

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	userID := uuid.New()
	otherRegID := uuid.New()
	festID := uuid.New()
	eventID := uuid.New()
	regID := uuid.New()
	payID := uuid.New()
	payRefundedID := uuid.New()

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = pool.Exec(cCtx, `DELETE FROM payments WHERE id IN ($1, $2)`, payID, payRefundedID)
		_, _ = pool.Exec(cCtx, `DELETE FROM event_registrations WHERE id IN ($1, $2)`, regID, otherRegID)
		_, _ = pool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, eventID)
		_, _ = pool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = pool.Exec(cCtx, `DELETE FROM users WHERE id = $1`, userID)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'Hardening User', 'PARTICIPANT')`,
		userID, "sub-"+userID.String()[:8], "dh-"+userID.String()[:8]+"@example.com")
	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'DH Fest', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, "dhfest-"+uuid.NewString()[:8])
	mustExec(`INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, is_paid, price_paise, max_capacity, registration_state, registration_type, created_by) VALUES ($1, $2, $3, 'DH Event', NOW()+INTERVAL '2 days', NOW()+INTERVAL '3 days', 'PUBLISHED', 'PUBLIC', 'COMPETITION', 'PUBLISHED', true, 30000, 10, 'OPEN', 'INDIVIDUAL', $4)`,
		eventID, festID, "dhev-"+uuid.NewString()[:8], userID)
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, price_quoted_paise, hold_expires_at, ticket_code) VALUES ($1, $2, $3, 'REGISTERED', 'ATTENDEE', 30000, NOW()+INTERVAL '10 minutes', $4)`,
		regID, eventID, userID, "DH"+uuid.NewString()[:6])
	mustExec(`INSERT INTO payments (id, registration_id, gateway, gateway_order_id, amount_paise, status, idempotency_key) VALUES
		($1, $3, 'razorpay', $4, 30000, 'PAID', $6),
		($2, $3, 'razorpay', $5, 30000, 'REFUNDED', $7)`,
		payID, payRefundedID, regID, "dh_ord_1_"+uuid.NewString()[:8], "dh_ord_2_"+uuid.NewString()[:8], "dh-idem-1-"+uuid.NewString(), "dh-idem-2-"+uuid.NewString())

	expectDenied := func(label, q string, args ...any) {
		t.Helper()
		err := database.WithUserContextTx(ctx, appPool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error {
			_, e := tx.Exec(ctx, q, args...)
			return e
		})
		if err == nil {
			t.Fatalf("expected PostgreSQL to reject %s, but it succeeded", label)
		}
	}

	// Denied direct updates & deletes by nst_app.
	expectDenied("payments.amount_paise update", `UPDATE payments SET amount_paise = 1 WHERE id = $1`, payID)
	expectDenied("payments.registration_id update", `UPDATE payments SET registration_id = $2 WHERE id = $1`, payID, otherRegID)
	expectDenied("payments.gateway update", `UPDATE payments SET gateway = 'fake' WHERE id = $1`, payID)
	expectDenied("payments.gateway_order_id update", `UPDATE payments SET gateway_order_id = 'tampered' WHERE id = $1`, payID)
	expectDenied("payments delete", `DELETE FROM payments WHERE id = $1`, payID)
	expectDenied("payments status regression out of REFUNDED", `UPDATE payments SET status = 'PAID' WHERE id = $1`, payRefundedID)

	expectDenied("event_registrations.checked_in_at update", `UPDATE event_registrations SET checked_in_at = NOW() WHERE id = $1`, regID)
	expectDenied("event_registrations.swag_claimed_at update", `UPDATE event_registrations SET swag_claimed_at = NOW() WHERE id = $1`, regID)
	expectDenied("event_registrations.ticket_token update", `UPDATE event_registrations SET ticket_token = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' WHERE id = $1`, regID)
	expectDenied("event_registrations.ticket_code update", `UPDATE event_registrations SET ticket_code = 'FORGED12' WHERE id = $1`, regID)
	expectDenied("event_registrations.ticket_secret update", `UPDATE event_registrations SET ticket_secret = 'forged' WHERE id = $1`, regID)
	expectDenied("event_registrations.price_quoted_paise update", `UPDATE event_registrations SET price_quoted_paise = 0 WHERE id = $1`, regID)
	expectDenied("event_registrations delete", `DELETE FROM event_registrations WHERE id = $1`, regID)

	// Allowed legitimate updates by nst_app.
	if err := database.WithUserContextTx(ctx, appPool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, e := tx.Exec(ctx, `UPDATE payments SET status = 'REFUND_PENDING', updated_at = NOW() WHERE id = $1`, payID); e != nil {
			return e
		}
		if _, e := tx.Exec(ctx, `UPDATE event_registrations SET registration_status = 'CANCELLED', deleted_at = NOW() WHERE id = $1`, regID); e != nil {
			return e
		}
		return nil
	}); err != nil {
		t.Fatalf("expected legitimate runtime updates to succeed, got %v", err)
	}
}
