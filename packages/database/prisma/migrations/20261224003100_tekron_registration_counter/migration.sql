BEGIN;
-- The participant can change a registration but cannot edit events. Derive the
-- displayed count from committed registrations, never from an input delta.
CREATE FUNCTION public.tekron_sync_registration_count(reg uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE ev uuid;
BEGIN
  SELECT e.id INTO ev FROM public.events e
    JOIN public.event_registrations r ON r.event_id=e.id
    WHERE r.id=reg AND e.fest_id IS NOT NULL AND e.deleted_at IS NULL
      AND (r.user_id=public.current_user_id() OR current_setting('app.global_role',true)='PLATFORM_ADMIN')
    FOR NO KEY UPDATE OF e;
  IF NOT FOUND THEN RAISE EXCEPTION 'Registration unavailable' USING ERRCODE='42501'; END IF;
  UPDATE public.events SET registration_count=(
    SELECT count(*) FROM public.event_registrations
      WHERE event_id=ev AND registration_status='REGISTERED' AND deleted_at IS NULL
  ) WHERE id=ev;
END
$$;
REVOKE ALL ON FUNCTION public.tekron_sync_registration_count(uuid) FROM PUBLIC,nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_sync_registration_count(uuid) TO nst_app;
COMMIT;
