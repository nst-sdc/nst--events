package worker

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/mailer"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/notifications"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/payment"
)

const tekronMaxJobAttempts = 5

func (w *Worker) initTekronDeps(ctx context.Context) (payment.PaymentGateway, mailer.Mailer) {
	w.tekronDepsOnce.Do(func() {
		gw, gwErr := payment.SelectGateway(w.cfg.PaymentsMode, w.cfg.RazorpayKeyID, w.cfg.RazorpayKeySecret, "", "", false)
		if gwErr != nil {
			if w.logger != nil {
				w.logger.ErrorContext(ctx, "payment gateway initialization failed closed; refusing FakeGateway fallback", slog.String("mode", w.cfg.PaymentsMode), slog.String("error", gwErr.Error()))
			}
			gw = payment.DisabledGateway{Reason: gwErr}
		}
		w.tekronGW = gw

		switch strings.ToLower(strings.TrimSpace(w.cfg.MailerMode)) {
		case "ses":
			sesMailer, err := mailer.NewSESMailerContext(ctx, w.cfg.AWSRegion, w.cfg.AWSSESFromEmail, "", "", "", "")
			if err != nil {
				if w.logger != nil {
					w.logger.ErrorContext(ctx, "failed to initialize SESMailer; email jobs will fail closed", slog.String("error", err.Error()))
				}
				w.tekronMailer = failingMailer{err: err}
			} else {
				w.tekronMailer = sesMailer
			}
		default:
			if strings.EqualFold(w.cfg.NodeEnv, "production") {
				err := fmt.Errorf("MAILER_MODE=%q is not permitted in production; refusing FakeMailer fallback", w.cfg.MailerMode)
				if w.logger != nil {
					w.logger.ErrorContext(ctx, "mailer initialization failed closed", slog.String("error", err.Error()))
				}
				w.tekronMailer = failingMailer{err: err}
			} else {
				w.tekronMailer = &mailer.FakeMailer{}
			}
		}
	})
	return w.tekronGW, w.tekronMailer
}

// ProcessTekronJobs expires stale payment holds and processes due Tekron jobs (refunds, waitlist promotion, email).
func (w *Worker) ProcessTekronJobs(ctx context.Context) {
	gw, m := w.initTekronDeps(ctx)

	if w.pool != nil {
		if err := w.QueueClockNotices(ctx); err != nil && w.logger != nil {
			w.logger.ErrorContext(ctx, "failed to schedule Tekron reminders")
		}
	}
	w.ProcessTekronJobsWithDeps(ctx, gw, m)
}

type permanentJobError struct{ err error }

func (e permanentJobError) Error() string { return e.err.Error() }
func (e permanentJobError) Unwrap() error { return e.err }

func (w *Worker) isPermanentJobError(err error) bool {
	var p permanentJobError
	return errors.As(err, &p)
}

type failingMailer struct{ err error }

func (f failingMailer) Send(_ context.Context, _ mailer.EmailMessage) (string, error) {
	return "", f.err
}

// ProcessTekronJobsWithDeps runs one pass of hold expiry + Tekron job processing with injected gateway and mailer.
func (w *Worker) ProcessTekronJobsWithDeps(ctx context.Context, gw payment.PaymentGateway, m mailer.Mailer) {
	if w.pool == nil {
		return
	}
	if gw == nil {
		gw = payment.FakeGateway{}
	}
	if m == nil {
		m = &mailer.FakeMailer{}
	}

	// 1. Expire stale PENDING_PAYMENT holds and enqueue waitlist promotion.
	if err := w.withTx(ctx, func(tx pgx.Tx, q *sqlc.Queries) error {
		if _, err := tx.Exec(ctx, "SET LOCAL app.worker_claim='expiry'"); err != nil {
			return fmt.Errorf("scope expiry: %w", err)
		}
		rows, err := tx.Query(ctx, `
			UPDATE event_registrations
			SET registration_status = 'EXPIRED'
			WHERE registration_status = 'PENDING_PAYMENT'
			  AND hold_expires_at IS NOT NULL
			  AND hold_expires_at < NOW()
			  AND deleted_at IS NULL
			RETURNING event_id
		`)
		if err != nil {
			return err
		}
		defer rows.Close()

		seen := make(map[uuid.UUID]struct{}, 4)
		for rows.Next() {
			var eventID uuid.UUID
			if err := rows.Scan(&eventID); err != nil {
				return err
			}
			seen[eventID] = struct{}{}
		}
		if rows.Err() != nil {
			return rows.Err()
		}
		for evID := range seen {
			payload, _ := json.Marshal(map[string]any{"eventId": evID})
			if eErr := q.EnqueueJob(ctx, sqlc.EnqueueJobParams{
				Kind:    "waitlist.promote",
				Payload: string(payload),
				RunAt:   time.Now().UTC(),
			}); eErr != nil {
				return eErr
			}
		}
		return nil
	}); err != nil && w.logger != nil {
		w.logger.ErrorContext(ctx, "tekron hold expiration failed")
	}
	// Only this atomic claim returns lease tokens. Never log them or persist them in payloads.
	jobs := make([]jobRow, 0, 20)
	if err := w.withTx(ctx, func(tx pgx.Tx, _ *sqlc.Queries) error {
		rows, qErr := tx.Query(ctx, "SELECT id,kind,payload,attempts,lease_token FROM public.claim_tekron_jobs()")
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var j jobRow
			if sErr := rows.Scan(&j.ID, &j.Kind, &j.Payload, &j.Attempts, &j.Token); sErr != nil {
				return sErr
			}
			jobs = append(jobs, j)
		}
		return rows.Err()
	}); err != nil {
		if w.logger != nil {
			w.logger.WarnContext(ctx, "tekron job claim failed", slog.String("error", err.Error()))
		}
		return
	}

	for _, j := range jobs {
		if ctx.Err() != nil {
			return
		}
		var procErr error
		func() {
			defer func() {
				if rec := recover(); rec != nil {
					procErr = fmt.Errorf("tekron job %s panic: %v", j.Kind, rec)
				}
			}()
			switch j.Kind {
			case "payment.refund":
				procErr = w.handleRefundJob(ctx, gw, j)
			case "waitlist.promote":
				procErr = w.handleWaitlistPromoteJob(ctx, j)
			case "email.send":
				procErr = w.handleEmailJob(ctx, m, j)
			default:
				procErr = permanentJobError{err: fmt.Errorf("unknown tekron job kind: %s", j.Kind)}
			}
		}()

		if err := w.withClaim(ctx, j, func(tx pgx.Tx, _ *sqlc.Queries) error {
			state, detail := "DONE", ""
			if procErr != nil {
				state, detail = "PENDING", procErr.Error()
				if j.Attempts >= tekronMaxJobAttempts || w.isPermanentJobError(procErr) {
					state = "FAILED"
				}
			}
			if _, err := tx.Exec(ctx, "SELECT public.finish_tekron_job($1,$2)", state, detail); err != nil {
				return fmt.Errorf("finish job: %w", err)
			}
			return nil
		}); err != nil && w.logger != nil {
			w.logger.ErrorContext(ctx, "tekron job finalization failed", slog.String("job_id", j.ID.String()))
		}
		if procErr != nil && w.logger != nil {
			w.logger.WarnContext(ctx, "tekron job failed", slog.String("job_id", j.ID.String()), slog.String("kind", j.Kind), slog.Int("attempt", int(j.Attempts)), slog.Bool("terminal", j.Attempts >= tekronMaxJobAttempts || w.isPermanentJobError(procErr)))
		}
	}
}

type jobRow struct {
	Token    uuid.UUID
	ID       uuid.UUID
	Kind     string
	Payload  []byte
	Attempts int32
}

// Bind each transaction (including post-provider reconciliation) to the same claim.
func (w *Worker) withClaim(ctx context.Context, job jobRow, fn func(pgx.Tx, *sqlc.Queries) error) error {
	return w.withTx(ctx, func(tx pgx.Tx, q *sqlc.Queries) error {
		// Force parameter binding even when the pool uses simple protocol so
		// the token does not appear in SQL statement text.
		if _, err := tx.Exec(ctx, "SELECT public.bind_tekron_job($1,$2,$3)", pgx.QueryExecModeExec, job.ID, job.Attempts, job.Token); err != nil {
			return fmt.Errorf("bind worker claim: %w", err)
		}
		return fn(tx, q)
	})
}

func (w *Worker) handleRefundJob(ctx context.Context, gw payment.PaymentGateway, job jobRow) error {
	var payload struct {
		PaymentID uuid.UUID `json:"paymentId"`
		Reason    string    `json:"reason"`
	}
	if err := json.Unmarshal(job.Payload, &payload); err != nil {
		return permanentJobError{err: err}
	}

	// This marker commits before dispatch. After a crash we cannot tell whether
	// the gateway accepted the refund. Only reconciliation may authorize another attempt.
	var refID string
	var regID uuid.UUID
	var amount int64
	var dispatch bool
	if err := w.withClaim(ctx, job, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var gateway, status string
		var testPayment, hasReceipt, needsReview bool
		err := tx.QueryRow(ctx, `
  SELECT coalesce(gateway_payment_id,''), registration_id, amount_paise, status::text,
         coalesce(gateway_refund_id,'')<>'', gateway,is_test,coalesce(refund_error,'')<>''
  FROM payments WHERE id=$1 FOR UPDATE`, payload.PaymentID).Scan(&refID, &regID, &amount, &status, &hasReceipt, &gateway, &testPayment, &needsReview)
		if errors.Is(err, pgx.ErrNoRows) {
			return permanentJobError{err: fmt.Errorf("payment %s no longer exists", payload.PaymentID)}
		}
		if err != nil {
			return err
		}
		if status != "REFUND_PENDING" || hasReceipt {
			return nil
		}
		if needsReview {
			return permanentJobError{err: errors.New("refund requires operator reconciliation")}
		}
		refID = strings.TrimSpace(refID)
		if refID == "" {
			return permanentJobError{err: errors.New("missing gateway_payment_id")}
		}
		if gateway != gw.Name() || testPayment == (w.cfg.PaymentsMode == "live") {
			return permanentJobError{err: errors.New("refund requires matching payment gateway and environment")}
		}
		tag, err := tx.Exec(ctx, `UPDATE payments SET refund_error='SUBMISSION_UNCERTAIN', updated_at=now() WHERE id=$1`, payload.PaymentID)
		if err != nil {
			return fmt.Errorf("reserve refund: %w", err)
		}
		if tag.RowsAffected() != 1 {
			return errors.New("refund reservation unavailable")
		}
		if _, err := tx.Exec(ctx, `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,new_state,ip_address)
    VALUES(NULL,'REFUND_DISPATCH_STARTED','TEKRON_PAYMENT',$1,'{"status":"REFUND_PENDING"}','')`, payload.PaymentID); err != nil {
			return fmt.Errorf("audit refund submission: %w", err)
		}
		dispatch = true
		return nil
	}); err != nil {
		return err
	}
	if !dispatch {
		return nil
	}
	gwRefundID, refundErr := gw.Refund(ctx, refID, amount, payload.PaymentID.String())
	if refundErr != nil || strings.TrimSpace(gwRefundID) == "" {
		return permanentJobError{err: errors.New("refund outcome uncertain, reconcile with provider")}
	}

	return w.withClaim(ctx, job, func(tx pgx.Tx, q *sqlc.Queries) error {
		var curStatus string
		if err := tx.QueryRow(ctx, `SELECT status::text FROM payments WHERE id = $1 FOR UPDATE`, payload.PaymentID).Scan(&curStatus); err != nil {
			return err
		}
		if curStatus != "REFUND_PENDING" {
			return nil
		}
		// Razorpay acceptance is asynchronous. Only refund.processed settles it.
		if gw.Name() == "razorpay" {
			_, err := tx.Exec(ctx, `UPDATE payments SET gateway_refund_id=$2,refund_error=NULL,updated_at=now() WHERE id=$1 AND gateway_refund_id IS NULL AND refund_error='SUBMISSION_UNCERTAIN'`, payload.PaymentID, gwRefundID)
			return err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE payments
			SET status = 'REFUNDED',
			    gateway_refund_id = $2,
			    refund_error = NULL,
			    updated_at = NOW()
			WHERE id = $1
		`, payload.PaymentID, gwRefundID); err != nil {
			return err
		}
		metaJSON, _ := json.Marshal(map[string]any{
			"gatewayRefundId": gwRefundID,
			"amountPaise":     amount,
			"reason":          payload.Reason,
		})
		if _, err := tx.Exec(ctx, `
			INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address)
			VALUES (NULL, 'PAYMENT_REFUNDED', 'TEKRON_PAYMENT', $1, $2::jsonb, '')
		`, payload.PaymentID, string(metaJSON)); err != nil {
			return err
		}

		emailPayload, _ := json.Marshal(map[string]any{
			"category":       mailer.CategoryCancellationRefund,
			"registrationId": regID,
			"paymentId":      payload.PaymentID,
			"idempotencyKey": fmt.Sprintf("%s:%s:%s", mailer.CategoryCancellationRefund, regID, payload.PaymentID),
		})
		err := q.EnqueueJob(ctx, sqlc.EnqueueJobParams{
			Kind:    "email.send",
			Payload: string(emailPayload),
			RunAt:   time.Now().UTC(),
		})
		return err
	})
}

func (w *Worker) handleWaitlistPromoteJob(ctx context.Context, job jobRow) error {
	var payload struct {
		EventID uuid.UUID `json:"eventId"`
	}
	if err := json.Unmarshal(job.Payload, &payload); err != nil {
		return permanentJobError{err: err}
	}
	return w.withClaim(ctx, job, func(tx pgx.Tx, q *sqlc.Queries) error {
		var isPaid bool
		var regState string
		var endTime time.Time
		var maxCap, maxPart pgtype.Int4
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, payload.EventID); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			SELECT is_paid, public.tekron_effective_state(registration_state,fest_visibility,registration_start_time,registration_end_time,end_time)::text, end_time, max_capacity, max_participants
			FROM events WHERE id = $1 AND deleted_at IS NULL
		`, payload.EventID).Scan(&isPaid, &regState, &endTime, &maxCap, &maxPart); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return permanentJobError{err: fmt.Errorf("event %s no longer exists", payload.EventID)}
			}
			return err
		}
		if regState != "OPEN" || time.Now().UTC().After(endTime) {
			return nil
		}
		var active int32
		if err := tx.QueryRow(ctx, `
			SELECT COUNT(*)::int FROM event_registrations
			WHERE event_id = $1 AND deleted_at IS NULL
			  AND (registration_status = 'REGISTERED' OR (registration_status = 'PENDING_PAYMENT' AND hold_expires_at > NOW()))
		`, payload.EventID).Scan(&active); err != nil {
			return err
		}

		openSlots := int32(20)
		if maxCap.Valid {
			if rem := maxCap.Int32 - active; rem < openSlots {
				openSlots = rem
			}
		}
		if maxPart.Valid {
			if rem := maxPart.Int32 - active; rem < openSlots {
				openSlots = rem
			}
		}
		if openSlots <= 0 {
			return nil
		}

		rows, err := tx.Query(ctx, `
			SELECT id FROM event_registrations
			WHERE event_id = $1 AND registration_status = 'WAITLISTED' AND deleted_at IS NULL
			ORDER BY waitlist_position ASC NULLS LAST, registered_at ASC
			LIMIT $2 FOR UPDATE SKIP LOCKED
		`, payload.EventID, openSlots)
		if err != nil {
			return err
		}
		var promotedIDs []uuid.UUID
		for rows.Next() {
			var rid uuid.UUID
			if sErr := rows.Scan(&rid); sErr != nil {
				rows.Close()
				return sErr
			}
			promotedIDs = append(promotedIDs, rid)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}

		var eventTitle string
		if tErr := tx.QueryRow(ctx, `SELECT title FROM events WHERE id = $1`, payload.EventID).Scan(&eventTitle); tErr != nil {
			eventTitle = "your event"
		}
		for _, regID := range promotedIDs {
			var promotedUserID uuid.UUID
			if uErr := tx.QueryRow(ctx, `SELECT user_id FROM event_registrations WHERE id = $1`, regID).Scan(&promotedUserID); uErr != nil {
				promotedUserID = uuid.Nil
			}
			if isPaid {
				if _, err = tx.Exec(ctx, `
					UPDATE event_registrations
					SET registration_status = 'PENDING_PAYMENT', hold_expires_at = NOW() + INTERVAL '10 minutes', waitlist_position = NULL
					WHERE id = $1
				`, regID); err != nil {
					return err
				}
			} else {
				if _, err = tx.Exec(ctx, `
					UPDATE event_registrations
					SET registration_status = 'REGISTERED', waitlist_position = NULL
					WHERE id = $1
				`, regID); err != nil {
					return err
				}
				if _, err = tx.Exec(ctx, `SELECT public.tekron_increment_event_registration_count($1)`, payload.EventID); err != nil {
					return err
				}
			}

			if promotedUserID != uuid.Nil {
				bodyText := fmt.Sprintf("You have been promoted from the waitlist for %s.", eventTitle)
				if isPaid {
					bodyText = fmt.Sprintf("A seat opened for %s. Complete payment within 10 minutes to confirm your spot.", eventTitle)
				}
				if nErr := notifications.Enqueue(ctx, tx, notifications.EnqueueParams{
					UserID:            promotedUserID,
					Type:              "WAITLIST_PROMOTED",
					Title:             fmt.Sprintf("Seat available: %s", eventTitle),
					Body:              bodyText,
					PreferenceGate:    "push_enabled",
					Priority:          "HIGH",
					IdempotencyString: fmt.Sprintf("WAITLIST_PROMOTED:%s:%s", payload.EventID, regID),
					Metadata: map[string]any{
						"entity_ids": map[string]any{
							"event_id":        payload.EventID.String(),
							"registration_id": regID.String(),
						},
						"routing": map[string]any{
							"fallback": "/tekron/me",
						},
					},
				}); nErr != nil {
					return fmt.Errorf("enqueue waitlist promotion notification: %w", nErr)
				}
			}

			emailPayload, _ := json.Marshal(map[string]any{
				"category":       mailer.CategoryWaitlistPromoted,
				"registrationId": regID,
				"eventId":        payload.EventID,
				"idempotencyKey": fmt.Sprintf("%s:%s", mailer.CategoryWaitlistPromoted, regID),
			})
			if err = q.EnqueueJob(ctx, sqlc.EnqueueJobParams{
				Kind:    "email.send",
				Payload: string(emailPayload),
				RunAt:   time.Now().UTC(),
			}); err != nil {
				return err
			}
		}

		// Auto-chain a follow-up batch when the batch cap was filled and more open seats + waitlisted users remain.
		if int32(len(promotedIDs)) == 20 {
			nextActive := active + int32(len(promotedIDs))
			moreSeats := (!maxCap.Valid || nextActive < maxCap.Int32) && (!maxPart.Valid || nextActive < maxPart.Int32)
			if moreSeats {
				var hasMoreWL, alreadyQueued bool
				if err := tx.QueryRow(ctx, `
					SELECT EXISTS (
						SELECT 1 FROM event_registrations
						WHERE event_id = $1 AND registration_status = 'WAITLISTED' AND deleted_at IS NULL
					)
				`, payload.EventID).Scan(&hasMoreWL); err != nil {
					return err
				}
				if hasMoreWL {
					if err := tx.QueryRow(ctx, `
						SELECT EXISTS (
							SELECT 1 FROM jobs
							WHERE kind = 'waitlist.promote'
							  AND status = 'PENDING'
							  AND payload->>'eventId' = $1
						)
					`, payload.EventID.String()).Scan(&alreadyQueued); err != nil {
						return err
					}
					if !alreadyQueued {
						// The claim query uses the database clock. Schedule immediate
						// continuation against that same clock, even after host suspension.
						if _, err := tx.Exec(ctx, `INSERT INTO jobs(kind,payload,run_at)
                          VALUES('waitlist.promote',jsonb_build_object('eventId',$1::uuid),now())`, payload.EventID); err != nil {
							return err
						}
					}
				}
			}
		}
		return nil
	})
}

func (w *Worker) handleEmailJob(ctx context.Context, m mailer.Mailer, job jobRow) error {
	var payload struct {
		Category       string     `json:"category"`
		RegistrationID *uuid.UUID `json:"registrationId"`
		StaffUserID    *uuid.UUID `json:"staffUserId"`
		PaymentID      *uuid.UUID `json:"paymentId"`
		EventID        *uuid.UUID `json:"eventId"`
		IncidentID     *uuid.UUID `json:"incidentId"`
		RecipientID    *uuid.UUID `json:"recipientId"`
		Title          string     `json:"title"`
		IncidentType   string     `json:"incidentType"`
		Location       string     `json:"location"`
		IdempotencyKey string     `json:"idempotencyKey"`
		SourceID       *uuid.UUID `json:"sourceId"`
		NoticeTime     *time.Time `json:"noticeTime"`
		NewVenue       *string    `json:"newVenue"`
		NewStart       *time.Time `json:"newStartTime"`
		NewEnd         *time.Time `json:"newEndTime"`
	}
	if err := json.Unmarshal(job.Payload, &payload); err != nil {
		return permanentJobError{err: err}
	}
	if !mailer.IsValidCategory(payload.Category) {
		return permanentJobError{err: errors.New("unsupported email category")}
	}
	switch payload.Category {
	case mailer.CategoryReminder, mailer.CategoryStarting, mailer.CategoryCancelled, mailer.CategoryResults, mailer.CategoryCertificate:
		if payload.NoticeTime == nil || payload.RegistrationID == nil {
			return permanentJobError{err: errors.New("missing notice reference")}
		}
	}
	isIncidentAlert := payload.Category == mailer.CategoryIncidentCritical && payload.IncidentID != nil && payload.RecipientID != nil
	if !isIncidentAlert && payload.RegistrationID == nil && (payload.StaffUserID == nil || payload.EventID == nil) {
		return permanentJobError{err: errors.New("missing email recipient reference")}
	}

	idemKey := strings.TrimSpace(payload.IdempotencyKey)
	if idemKey == "" {
		switch {
		case isIncidentAlert:
			idemKey = fmt.Sprintf("%s:%s:%s", payload.Category, *payload.IncidentID, *payload.RecipientID)
		case payload.StaffUserID != nil && payload.EventID != nil:
			idemKey = fmt.Sprintf("%s:staff:%s:%s", payload.Category, *payload.EventID, *payload.StaffUserID)
		case payload.PaymentID != nil:
			idemKey = fmt.Sprintf("%s:%s:%s", payload.Category, *payload.RegistrationID, *payload.PaymentID)
		default:
			idemKey = fmt.Sprintf("%s:%s", payload.Category, *payload.RegistrationID)
		}
	}

	// 1. Load non-sensitive template data from DB.
	var (
		recipientEmail  string
		participantName string
		eventID         *uuid.UUID
		eventName       string
		eventSlug       string
		ticketCode      pgtype.Text
		teamCode        pgtype.Text
		startTime       pgtype.Timestamptz
		endTime         pgtype.Timestamptz
		venue           pgtype.Text
		dashboardURL    = w.cfg.WebAppURL + "/tekron/me"
	)
	//nolint:gocritic // explicit branch keeps incident vs registration vs staff queries readable
	if isIncidentAlert {
		dashboardURL = w.cfg.WebAppURL + "/tekron/staff/incidents"
		if err := w.withClaim(ctx, job, func(tx pgx.Tx, _ *sqlc.Queries) error {
			return tx.QueryRow(ctx, `
				SELECT u.email, u.full_name
				FROM users u
				WHERE u.id = $1 AND u.deleted_at IS NULL
			`, *payload.RecipientID).Scan(&recipientEmail, &participantName)
		}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return permanentJobError{err: fmt.Errorf("incident recipient %s no longer exists", *payload.RecipientID)}
			}
			return err
		}
		eventName = strings.TrimSpace(payload.Title)
		if eventName == "" {
			eventName = "Critical Operational Incident"
		}
		if loc := strings.TrimSpace(payload.Location); loc != "" {
			venue = pgtype.Text{String: loc, Valid: true}
		}
		eventID = payload.EventID
	} else if payload.RegistrationID != nil {
		var regStatus string
		var published bool
		current := true
		if err := w.withClaim(ctx, job, func(tx pgx.Tx, _ *sqlc.Queries) error {
			if payload.NoticeTime != nil {
				if err := tx.QueryRow(ctx, "SELECT public.tekron_notice_current($1,$2,$3,$4)", *payload.RegistrationID, payload.Category, payload.SourceID, *payload.NoticeTime).Scan(&current); err != nil {
					return fmt.Errorf("check notice eligibility: %w", err)
				}
				if !current {
					return nil
				}
			}
			var eid uuid.UUID
			if qErr := tx.QueryRow(ctx, `
				SELECT u.email, u.full_name, e.id, e.title, COALESCE(e.slug, ''), r.ticket_code, t.join_code,r.registration_status::text,
                       e.deleted_at IS NULL AND e.fest_visibility IS NOT DISTINCT FROM 'PUBLISHED',
				       e.start_time, e.end_time, e.location_name
				FROM event_registrations r
				JOIN users u ON u.id = r.user_id
				JOIN events e ON e.id = r.event_id
				LEFT JOIN teams t ON t.id = r.team_id
				WHERE r.id = $1 AND u.deleted_at IS NULL AND (r.deleted_at IS NULL OR $2='CANCELLATION_REFUND')
            `, *payload.RegistrationID, payload.Category).Scan(
				&recipientEmail, &participantName, &eid, &eventName, &eventSlug,
				&ticketCode, &teamCode, &regStatus, &published, &startTime, &endTime, &venue,
			); qErr != nil {
				return qErr
			}
			eventID = &eid
			return nil
		}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return permanentJobError{err: fmt.Errorf("registration %s no longer exists", *payload.RegistrationID)}
			}
			return err
		}
		if !published && (payload.Category == mailer.CategoryBookingConfirmed || payload.Category == mailer.CategoryWaitlistPromoted || payload.Category == mailer.CategoryScheduleVenueChange) {
			return nil
		}
		if !current || (payload.Category == mailer.CategoryScheduleVenueChange && payload.NewVenue != nil && *payload.NewVenue != venue.String) {
			return nil
		}
		if payload.Category == mailer.CategoryResults && eventSlug != "" {
			dashboardURL = w.cfg.WebAppURL + "/tekron/" + url.PathEscape(eventSlug)
		}
		if payload.Category == mailer.CategoryBookingConfirmed && regStatus != "REGISTERED" {
			return nil
		}
		if (payload.Category == mailer.CategoryWaitlistPromoted || payload.Category == mailer.CategoryScheduleVenueChange) && regStatus != "REGISTERED" && regStatus != "PENDING_PAYMENT" {
			return nil
		}
	} else {
		if err := w.withClaim(ctx, job, func(tx pgx.Tx, _ *sqlc.Queries) error {
			var eid uuid.UUID
			if qErr := tx.QueryRow(ctx, `
				SELECT u.email, u.full_name, e.id, e.title, COALESCE(e.slug, ''),
				       e.start_time, e.end_time, e.location_name
				FROM users u
				JOIN events e ON e.id = $2
				WHERE u.id = $1 AND u.deleted_at IS NULL AND e.deleted_at IS NULL AND e.fest_visibility='PUBLISHED'
			`, *payload.StaffUserID, *payload.EventID).Scan(
				&recipientEmail, &participantName, &eid, &eventName, &eventSlug,
				&startTime, &endTime, &venue,
			); qErr != nil {
				return qErr
			}
			eventID = &eid
			return nil
		}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return permanentJobError{err: fmt.Errorf("staff %s or event %s no longer exists", *payload.StaffUserID, *payload.EventID)}
			}
			return err
		}
	}

	if payload.Category == mailer.CategoryScheduleVenueChange && ((payload.NewStart != nil && !startTime.Time.Equal(*payload.NewStart)) || (payload.NewEnd != nil && !endTime.Time.Equal(*payload.NewEnd))) {
		return nil
	}
	var (
		amountPaise    int64
		currency       = "INR"
		gatewayOrderID string
		refundStatus   string
		refundReason   string
	)
	if payload.PaymentID != nil {
		if err := w.withClaim(ctx, job, func(tx pgx.Tx, _ *sqlc.Queries) error {
			var gwOrder, rReason pgtype.Text
			err := tx.QueryRow(ctx, `
				SELECT amount_paise, gateway_order_id, status::text, refund_reason
				FROM payments WHERE id = $1 AND registration_id=$2
            `, *payload.PaymentID, payload.RegistrationID).Scan(&amountPaise, &gwOrder, &refundStatus, &rReason)
			if err == nil {
				gatewayOrderID = gwOrder.String
				refundReason = rReason.String
			}
			return err
		}); err != nil {
			return fmt.Errorf("load email payment: %w", err)
		}
	}

	ist := time.FixedZone("IST", 19800)
	data := mailer.TemplateData{
		ParticipantName: participantName,
		EventName:       eventName,
		EventSlug:       eventSlug,
		TicketCode:      ticketCode.String,
		TeamCode:        teamCode.String,
		AmountPaise:     amountPaise,
		Currency:        currency,
		GatewayOrderID:  gatewayOrderID,
		RefundStatus:    refundStatus,
		RefundReason:    refundReason,
		Venue:           venue.String,
		DashboardURL:    dashboardURL,
	}
	if payload.PaymentID != nil {
		data.PaymentID = payload.PaymentID.String()
	}
	if startTime.Valid {
		data.StartTime = startTime.Time.In(ist).Format("02 Jan 2006 15:04 MST")
	}
	if endTime.Valid {
		data.EndTime = endTime.Time.In(ist).Format("02 Jan 2006 15:04 MST")
	}

	subject, htmlBody, textBody, err := mailer.RenderTemplate(payload.Category, data)
	if err != nil {
		return err
	}

	// 2. Idempotency claim in email_deliveries (nil-safe registration_id & event_id).
	var alreadySent, uncertain bool
	var lease time.Time
	if err := w.withClaim(ctx, job, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, iErr := tx.Exec(ctx, `
			INSERT INTO email_deliveries (
				idempotency_key, category, recipient_email, subject,
				event_id, registration_id, payment_id, status
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING')
			ON CONFLICT (idempotency_key) DO NOTHING
		`, idemKey, payload.Category, recipientEmail, subject, eventID, payload.RegistrationID, payload.PaymentID); iErr != nil {
			return iErr
		}
		var status string
		if sErr := tx.QueryRow(ctx, `SELECT status FROM email_deliveries WHERE idempotency_key = $1 FOR UPDATE`, idemKey).Scan(&status); sErr != nil {
			return sErr
		}
		alreadySent = status == "SENT"
		if alreadySent {
			return nil
		}
		if status == "UNCERTAIN" {
			uncertain = true
			return nil
		}
		if status == "SENDING" {
			tag, err := tx.Exec(ctx, `UPDATE email_deliveries SET status='UNCERTAIN',last_error='Expired dispatch lease. Confirm with provider.', updated_at=now()
               WHERE idempotency_key=$1 AND updated_at<now()-interval '2 minutes'`, idemKey)
			if err != nil {
				return err
			}
			if tag.RowsAffected() == 0 {
				return errors.New("delivery already in progress")
			}
			uncertain = true
			return nil
		}
		err := tx.QueryRow(ctx, `UPDATE email_deliveries SET status='SENDING',updated_at=clock_timestamp()
            WHERE idempotency_key=$1 AND status IN ('PENDING','FAILED')
            RETURNING updated_at`, idemKey).Scan(&lease)
		if errors.Is(err, pgx.ErrNoRows) {
			return errors.New("delivery already in progress")
		}
		if err != nil {
			return err
		}
		return nil
	}); err != nil {
		return err
	}
	if uncertain {
		return permanentJobError{err: errors.New("delivery requires provider reconciliation")}
	}
	if alreadySent {
		return nil
	}

	// 3. Send via Mailer outside DB transaction.
	sendCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	providerMsgID, sendErr := m.Send(sendCtx, mailer.EmailMessage{
		IdempotencyKey: idemKey,
		Category:       payload.Category,
		To:             recipientEmail,
		Subject:        subject,
		HTMLBody:       htmlBody,
		TextBody:       textBody,
	})

	// Fence finalization so a slow sender cannot overwrite a replacement lease.
	status := "SENT"
	var lastError *string
	if sendErr != nil {
		status = "FAILED"
		msg := "provider send failed"
		var ambiguous *mailer.UncertainDelivery
		if errors.As(sendErr, &ambiguous) || errors.Is(sendErr, context.DeadlineExceeded) || errors.Is(sendErr, context.Canceled) {
			status = "UNCERTAIN"
			msg = "Provider outcome unknown. Reconcile before retry."
		}
		lastError = &msg
	}
	if err := w.withClaim(ctx, job, func(tx pgx.Tx, _ *sqlc.Queries) error {
		tag, err := tx.Exec(ctx, `UPDATE email_deliveries SET status=$2,attempts=attempts+1,
            provider_message_id=NULLIF($3,''),last_error=$4,
            sent_at=CASE WHEN $2='SENT' THEN now() END, updated_at=now()
            WHERE idempotency_key=$1 AND status='SENDING' AND updated_at=$5`, idemKey, status, providerMsgID, lastError, lease)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return errors.New("delivery lease changed")
		}
		return nil
	}); err != nil {
		return fmt.Errorf("record delivery result: %w", err)
	}
	if status == "UNCERTAIN" {
		return permanentJobError{err: errors.New("delivery requires provider reconciliation")}
	}
	if sendErr != nil {
		return errors.New("email provider failed")
	}
	return nil
}

// QueueClockNotices schedules a bounded batch of eligible reminders and start notices.
func (w *Worker) QueueClockNotices(ctx context.Context) error {
	return w.withTx(ctx, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, err := tx.Exec(ctx, "SELECT public.tekron_queue_clock_notices()"); err != nil {
			return fmt.Errorf("enqueue scheduled notices: %w", err)
		}
		return nil
	})
}
