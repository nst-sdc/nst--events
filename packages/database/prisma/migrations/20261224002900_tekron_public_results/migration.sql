BEGIN;
-- Public results display names only. Keep account and team records private.
CREATE FUNCTION public.tekron_public_results(rid uuid)
RETURNS TABLE (placement integer,label text,full_name text,team_name text,points_awarded integer,prize_note text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT x.placement,x.label,u.full_name,t.name,x.points_awarded,x.prize_note,x.created_at
 FROM public.fest_result_entries x JOIN public.fest_results r ON r.id=x.result_id
 JOIN public.events e ON e.id=r.event_id JOIN public.fests f ON f.id=e.fest_id
 LEFT JOIN public.users u ON u.id=x.user_id AND u.deleted_at IS NULL
 LEFT JOIN public.teams t ON t.id=x.team_id AND t.event_id=e.id
 WHERE x.result_id=rid AND r.status='PUBLISHED' AND f.status='PUBLISHED'
   AND e.fest_visibility IN ('PUBLISHED','ENDED') AND e.deleted_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.tekron_public_results(uuid) FROM PUBLIC,nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_public_results(uuid) TO nst_app;
COMMIT;
