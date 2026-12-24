-- Feature 18: Safe, transactional, concurrency-safe cleanup of definitively expired
-- payment_order_reservations rows. Never touches active holds, confirmed/captured
-- payments, or uncertain payment submissions. Writes non-sensitive audit entries.

CREATE OR REPLACE FUNCTION public.tekron_cleanup_expired_payment_reservations(
  p_ttl_seconds integer DEFAULT 1800,
  p_batch_size integer DEFAULT 100
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_ttl integer := GREATEST(COALESCE(p_ttl_seconds, 1800), 60);
  v_limit integer := LEAST(GREATEST(COALESCE(p_batch_size, 100), 1), 500);
  v_deleted integer := 0;
  rec record;
BEGIN
  FOR rec IN
    SELECT
      res.registration_id,
      res.receipt,
      res.amount_paise,
      res.gateway,
      res.is_test,
      res.created_at,
      r.registration_status::text AS reg_status
    FROM public.payment_order_reservations res
    JOIN public.event_registrations r ON r.id = res.registration_id
    WHERE res.created_at < (clock_timestamp() - make_interval(secs => v_ttl))
      AND (
        r.deleted_at IS NOT NULL
        OR r.registration_status IN ('CANCELLED', 'EXPIRED')
        OR (
          r.registration_status = 'PENDING_PAYMENT'
          AND r.hold_expires_at IS NOT NULL
          AND r.hold_expires_at < clock_timestamp()
        )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.payments p
        WHERE p.registration_id = res.registration_id
          AND (
            p.idempotency_key = res.idempotency_key
            OR p.status IN ('CREATED', 'PAID', 'REFUND_PENDING', 'REFUNDED', 'DISPUTED', 'MISMATCH')
            OR COALESCE(p.refund_error, '') = 'SUBMISSION_UNCERTAIN'
          )
      )
    ORDER BY res.created_at ASC
    LIMIT v_limit
    FOR UPDATE OF res SKIP LOCKED
  LOOP
    INSERT INTO public.audit_logs (
      actor_id,
      action,
      entity_type,
      entity_id,
      previous_state,
      ip_address
    ) VALUES (
      NULL,
      'RESERVATION_EXPIRED_CLEANUP',
      'TEKRON_PAYMENT_RESERVATION',
      rec.registration_id,
      jsonb_build_object(
        'receipt', rec.receipt,
        'amountPaise', rec.amount_paise,
        'gateway', rec.gateway,
        'isTest', rec.is_test,
        'registrationStatus', rec.reg_status,
        'createdAt', rec.created_at
      ),
      'worker'
    );

    DELETE FROM public.payment_order_reservations
    WHERE registration_id = rec.registration_id
      AND receipt = rec.receipt;

    v_deleted := v_deleted + 1;
  END LOOP;

  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.tekron_cleanup_expired_payment_reservations(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_cleanup_expired_payment_reservations(integer, integer) TO nst_worker;
