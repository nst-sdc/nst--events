-- Tekron 3.0 Prompt 6.6:
-- 1. SECURITY DEFINER aggregate-only helpers so nst_app gets exact capacity counts
--    without weakening owner-only RLS on event_registrations (zero PII exposed).
-- 2. Allow nst_worker to SELECT fest event_registrations for email.send, waitlist.promote,
--    and hold expiry (existing campus form-release policy stays untouched).

CREATE OR REPLACE FUNCTION public.tekron_event_active_seat_count(p_event_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COUNT(*)::int
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND deleted_at IS NULL
    AND (
      registration_status = 'REGISTERED'
      OR (registration_status = 'PENDING_PAYMENT' AND hold_expires_at > NOW())
    );
$$;

CREATE OR REPLACE FUNCTION public.tekron_event_max_waitlist_pos(p_event_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(MAX(waitlist_position), 0)::int
  FROM public.event_registrations
  WHERE event_id = p_event_id;
$$;

REVOKE ALL ON FUNCTION public.tekron_event_active_seat_count(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tekron_event_max_waitlist_pos(uuid) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_app') THEN
    GRANT EXECUTE ON FUNCTION public.tekron_event_active_seat_count(uuid) TO "nst_app";
    GRANT EXECUTE ON FUNCTION public.tekron_event_max_waitlist_pos(uuid) TO "nst_app";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_worker') THEN
    GRANT EXECUTE ON FUNCTION public.tekron_event_active_seat_count(uuid) TO "nst_worker";
    GRANT EXECUTE ON FUNCTION public.tekron_event_max_waitlist_pos(uuid) TO "nst_worker";

    DROP POLICY IF EXISTS "worker_tekron_event_registrations_select" ON "event_registrations";
    CREATE POLICY "worker_tekron_event_registrations_select" ON "event_registrations"
      FOR SELECT TO "nst_worker"
      USING (
        EXISTS (
          SELECT 1 FROM public.events e
          WHERE e.id = event_registrations.event_id
            AND e.fest_id IS NOT NULL
        )
      );
  END IF;
END
$$;
