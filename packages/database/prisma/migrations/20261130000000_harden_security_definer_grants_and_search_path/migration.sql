-- Security hardening migration:
-- 1. Standardize SECURITY DEFINER search_path to 'public', 'pg_catalog' (remove pg_temp).
-- 2. Revoke PUBLIC EXECUTE and grant explicitly to nst_app on SECURITY DEFINER functions.

ALTER FUNCTION public.lookup_public_student_clubs(uuid) SET search_path TO 'public', 'pg_catalog';
REVOKE ALL ON FUNCTION public.lookup_public_student_clubs(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_public_student_clubs(uuid) TO nst_app;

ALTER FUNCTION public.is_student_profile_public(uuid) SET search_path TO 'public', 'pg_catalog';
REVOKE ALL ON FUNCTION public.is_student_profile_public(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_student_profile_public(uuid) TO nst_app;

ALTER FUNCTION public.get_rate_limit_settings() SET search_path TO 'public', 'pg_catalog';
REVOKE ALL ON FUNCTION public.get_rate_limit_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_rate_limit_settings() TO nst_app;

ALTER FUNCTION public.get_active_rate_limit_overrides() SET search_path TO 'public', 'pg_catalog';
REVOKE ALL ON FUNCTION public.get_active_rate_limit_overrides() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_active_rate_limit_overrides() TO nst_app;

REVOKE ALL ON FUNCTION public.manual_mark_attendance(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manual_mark_attendance(uuid, uuid, text, text) TO nst_app;

REVOKE ALL ON FUNCTION public.manual_mark_attendance(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manual_mark_attendance(uuid, uuid) TO nst_app;

REVOKE ALL ON FUNCTION public.bulk_manual_mark_attendance(uuid, uuid[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bulk_manual_mark_attendance(uuid, uuid[], text) TO nst_app;

REVOKE ALL ON FUNCTION public.sync_offline_attendance(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_offline_attendance(jsonb) TO nst_app;

REVOKE ALL ON FUNCTION public.sync_offline_attendance_v9(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_offline_attendance_v9(jsonb) TO nst_app;

