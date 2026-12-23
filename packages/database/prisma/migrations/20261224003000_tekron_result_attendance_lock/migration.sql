BEGIN;
-- Undo locks the same registration before consulting the published results.
-- Take these locks before re-reading attendance in a fresh statement.
CREATE FUNCTION public.tekron_lock_result_attendance(rid uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM r.id
    FROM public.fest_results f
    JOIN public.event_registrations r ON r.event_id=f.event_id
    WHERE f.id=rid AND f.status='PUBLISHED' AND public.tekron_event_lead(f.event_id)
      AND EXISTS (SELECT FROM public.fest_result_entries x WHERE x.result_id=f.id
        AND (x.user_id=r.user_id OR x.team_id=r.team_id))
    ORDER BY r.id FOR UPDATE OF r;
END
$$;
REVOKE ALL ON FUNCTION public.tekron_lock_result_attendance(uuid) FROM PUBLIC,nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_lock_result_attendance(uuid) TO nst_app;
COMMIT;
