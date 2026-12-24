-- Feature 19: Database-level payment and registration security hardening.
-- Restrict nst_app to column-scoped UPDATEs only (no DELETE) on payments and
-- event_registrations, and enforce monotonic terminal REFUNDED state via trigger
-- for runtime roles (nst_app, nst_worker). Privileged updates (check-in, swag,
-- ticket tokens, payment immutables) remain strictly behind SECURITY DEFINER functions.

-- 1. Tighten nst_app privileges on public.payments.
REVOKE UPDATE, DELETE ON public.payments FROM nst_app;
GRANT UPDATE (
  status,
  gateway_payment_id,
  gateway_refund_id,
  refund_reason,
  refund_error,
  webhook_event_ids,
  raw,
  updated_at
) ON public.payments TO nst_app;

-- 2. Tighten nst_app privileges on public.event_registrations.
-- Check-in (checked_in_at), swag (swag_claimed_at), ticket credentials
-- (ticket_token, ticket_code, ticket_secret), price_quoted_paise, and identity
-- columns (event_id, user_id, team_id) can no longer be updated directly by nst_app.
REVOKE UPDATE, DELETE ON public.event_registrations FROM nst_app;
GRANT UPDATE (
  registration_status,
  hold_expires_at,
  deleted_at
) ON public.event_registrations TO nst_app;

-- 3. Guard terminal REFUNDED status against regression by runtime roles.
CREATE OR REPLACE FUNCTION public.tekron_guard_payment_status_runtime()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF current_user IN ('nst_app', 'nst_worker') THEN
    IF OLD.status = 'REFUNDED' AND NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Cannot transition payment status out of REFUNDED'
        USING ERRCODE = '22023';
    END IF;
    IF NEW.amount_paise IS DISTINCT FROM OLD.amount_paise
       OR NEW.registration_id IS DISTINCT FROM OLD.registration_id
       OR NEW.gateway IS DISTINCT FROM OLD.gateway
       OR NEW.gateway_order_id IS DISTINCT FROM OLD.gateway_order_id
       OR NEW.is_test IS DISTINCT FROM OLD.is_test
       OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Immutable payment fields cannot be modified'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_guard_runtime ON public.payments;
CREATE TRIGGER trg_payments_guard_runtime
  BEFORE UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.tekron_guard_payment_status_runtime();

