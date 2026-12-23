-- Tekron 3.0 Prompt 6.7: Tighten SECURITY DEFINER functions:
-- 1. Pin search_path to pg_catalog, public (pg_catalog first prevents shadowing built-ins).
-- 2. Restrict EXECUTE so nst_app gets ONLY the two aggregate helpers and nst_worker
--    gets ONLY tekron_increment_event_registration_count. PUBLIC remains revoked.

ALTER FUNCTION public.tekron_event_active_seat_count(uuid) SET search_path = pg_catalog, public;
ALTER FUNCTION public.tekron_event_max_waitlist_pos(uuid) SET search_path = pg_catalog, public;
ALTER FUNCTION public.tekron_increment_event_registration_count(uuid) SET search_path = pg_catalog, public;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_worker') THEN
    REVOKE EXECUTE ON FUNCTION public.tekron_event_active_seat_count(uuid) FROM "nst_worker";
    REVOKE EXECUTE ON FUNCTION public.tekron_event_max_waitlist_pos(uuid) FROM "nst_worker";
  END IF;
END
$$;
