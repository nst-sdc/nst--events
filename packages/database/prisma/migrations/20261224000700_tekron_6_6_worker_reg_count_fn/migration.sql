-- Tekron 3.0 Prompt 6.6: Narrow SECURITY DEFINER counter helper for waitlist.promote
-- so nst_worker does not trigger the campus event_clubs subquery in Allow UPDATE on events.
CREATE OR REPLACE FUNCTION public.tekron_increment_event_registration_count(p_event_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.events
  SET registration_count = registration_count + 1
  WHERE id = p_event_id
    AND fest_id IS NOT NULL
    AND deleted_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.tekron_increment_event_registration_count(uuid) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_worker') THEN
    REVOKE UPDATE (registration_count) ON TABLE "events" FROM "nst_worker";
    DROP POLICY IF EXISTS "worker_events_update" ON "events";
    GRANT EXECUTE ON FUNCTION public.tekron_increment_event_registration_count(uuid) TO "nst_worker";
  END IF;
END
$$;
