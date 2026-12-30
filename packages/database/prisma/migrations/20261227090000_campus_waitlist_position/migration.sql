-- The student role sees only its own registration. Match process_waitlist's
-- ordering without returning any other student's registration data.
CREATE OR REPLACE FUNCTION public.campus_my_waitlist_position(p_event_id uuid)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  WITH mine AS (
    SELECT r.id, r.team_id, r.registered_at
    FROM public.event_registrations r
    JOIN public.events e ON e.id = r.event_id
    WHERE r.event_id = p_event_id AND r.user_id = public.current_user_id()
      AND r.registration_status = 'WAITLISTED' AND r.deleted_at IS NULL
      AND e.fest_id IS NULL AND e.deleted_at IS NULL
  )
  SELECT CASE WHEN m.team_id IS NULL THEN (
    SELECT 1 + count(*)::integer FROM public.event_registrations r
    WHERE r.event_id = p_event_id AND r.team_id IS NULL
      AND r.registration_status = 'WAITLISTED' AND r.deleted_at IS NULL
      AND (r.registered_at, r.id) < (m.registered_at, m.id)
  ) ELSE (
    SELECT place FROM (
      SELECT t.id, row_number() OVER (ORDER BY min(r.registered_at), t.id)::integer AS place
      FROM public.teams t JOIN public.event_registrations r ON r.team_id = t.id
      WHERE t.event_id = p_event_id AND t.status = 'WAITLISTED'
        AND t.deleted_at IS NULL AND r.deleted_at IS NULL
      GROUP BY t.id
    ) ranked WHERE ranked.id = m.team_id
  ) END FROM mine m
$$;

REVOKE ALL ON FUNCTION public.campus_my_waitlist_position(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.campus_my_waitlist_position(uuid) TO nst_app;
