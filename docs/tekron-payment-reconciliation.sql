-- Tekron 3.0 Payment & Email Reconciliation Diagnostics (READ-ONLY)
-- Safe to run against staging or production replicas; performs no mutations.

-- 1. PAID payments whose registration is NOT confirmed (REGISTERED)
SELECT p.id AS payment_id,
       p.registration_id,
       p.gateway,
       p.gateway_order_id,
       p.gateway_payment_id,
       p.amount_paise,
       p.status AS payment_status,
       r.registration_status,
       p.updated_at
FROM payments p
JOIN event_registrations r ON r.id = p.registration_id
WHERE p.status = 'PAID'
  AND r.registration_status <> 'REGISTERED'
  AND r.deleted_at IS NULL
ORDER BY p.updated_at DESC;

-- 2. Confirmed REGISTERED paid-event registrations with NO verified PAID payment
SELECT r.id AS registration_id,
       r.event_id,
       e.title AS event_title,
       r.user_id,
       r.price_quoted_paise,
       r.registered_at
FROM event_registrations r
JOIN events e ON e.id = r.event_id
WHERE e.is_paid = true
  AND r.registration_status = 'REGISTERED'
  AND r.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM payments p
    WHERE p.registration_id = r.id AND p.status = 'PAID'
  )
ORDER BY r.registered_at DESC;

-- 3. REFUND_PENDING payments awaiting provider refund completion
SELECT p.id AS payment_id,
       p.registration_id,
       p.gateway,
       p.gateway_payment_id,
       p.amount_paise,
       p.refund_reason,
       p.refund_error,
       p.updated_at
FROM payments p
WHERE p.status = 'REFUND_PENDING'
ORDER BY p.updated_at ASC;

-- 4. Payments with unresolved provider refund errors
SELECT p.id AS payment_id,
       p.registration_id,
       p.status,
       p.gateway_payment_id,
       p.gateway_refund_id,
       p.refund_error,
       p.updated_at
FROM payments p
WHERE p.refund_error IS NOT NULL
ORDER BY p.updated_at DESC;

-- 5. Stuck or failed payment, refund, and transactional email jobs
SELECT id,
       kind,
       status,
       attempts,
       locked_at,
       run_at,
       last_error,
       updated_at
FROM jobs
WHERE kind IN ('payment.refund', 'waitlist.promote', 'email.send')
  AND (
    status = 'FAILED'
    OR (status = 'RUNNING' AND locked_at < NOW() - INTERVAL '5 minutes')
  )
ORDER BY updated_at DESC;


-- Gateway creation returned no durable result. Match receipt, mode, amount
-- and gateway against provider records before any operator resolution.
SELECT registration_id, receipt, amount_paise, gateway, is_test, created_at
FROM payment_order_reservations
WHERE created_at < NOW() - interval '2 minutes'
ORDER BY created_at;

-- Counts only. Export these with an approved reporting role and no participant labels.
SELECT e.id AS event_id, e.registration_count AS displayed,
       count(r.id) AS confirmed
FROM events e
LEFT JOIN event_registrations r ON r.event_id=e.id AND r.deleted_at IS NULL
 AND r.registration_status='REGISTERED'
WHERE e.fest_id IS NOT NULL AND e.deleted_at IS NULL
GROUP BY e.id HAVING e.registration_count <> count(r.id);

SELECT kind, count(*) FILTER (WHERE status='FAILED') AS failed,
       count(*) FILTER (WHERE status='RUNNING' AND coalesce(locked_at,updated_at) < now()-interval '5 minutes') AS stale,
       count(*) FILTER (WHERE status='PENDING' AND run_at<=now()) AS due,
       max(extract(epoch FROM now()-run_at)) FILTER (WHERE status='PENDING' AND run_at<=now()) AS oldest_due_seconds
FROM jobs WHERE kind IN ('payment.refund','waitlist.promote','email.send')
GROUP BY kind;

SELECT count(*) AS expired_delivery_leases FROM email_deliveries
WHERE status='SENDING' AND updated_at < now()-interval '2 minutes';

SELECT gateway, is_test, status, count(*) AS unresolved
FROM payments WHERE status='MISMATCH'
   OR (status='REFUND_PENDING' AND updated_at < now()-interval '1 hour')
GROUP BY gateway,is_test,status;

-- Provider submissions awaiting review. Never automatically resend these.
SELECT id, registration_id, gateway, is_test, amount_paise, gateway_payment_id,
       gateway_refund_id, updated_at,
       CASE WHEN refund_error='SUBMISSION_UNCERTAIN' THEN 'VERIFY_DISPATCH'
            WHEN refund_error IS NOT NULL THEN 'REVIEW_FAILURE'
            ELSE 'AWAIT_SETTLEMENT' END AS action
FROM payments
WHERE status='REFUND_PENDING'
ORDER BY updated_at;

-- Avoid exporting recipient, subject, payload and raw provider diagnostics.
SELECT id, category, event_id, registration_id, provider_message_id, attempts,
       status, updated_at
FROM email_deliveries
WHERE status='UNCERTAIN'
   OR (status='SENDING' AND updated_at < now()-interval '2 minutes')
ORDER BY updated_at;
