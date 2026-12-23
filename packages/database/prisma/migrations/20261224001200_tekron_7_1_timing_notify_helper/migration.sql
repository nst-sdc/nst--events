-- Tekron 3.0 Milestone 7.1: Narrow SECURITY DEFINER helper so updateEventTimings
-- can enqueue SCHEDULE_VENUE_CHANGE notification jobs for registered participants
-- without exposing any PII or weakening owner-only RLS on event_registrations.

CREATE OR REPLACE FUNCTION public.tekron_event_notify_reg_ids(p_event_id uuid)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT r.id
  FROM public.event_registrations r
  JOIN public.events e ON e.id = r.event_id
  WHERE r.event_id = p_event_id
    AND r.registration_status = 'REGISTERED'
    AND r.deleted_at IS NULL
    AND e.fest_id IS NOT NULL
    AND e.deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = e.fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          fm.fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR')
          OR (fm.fest_role = 'HEAD' AND fm.department_id = e.department_id)
        )
    );
$$;

REVOKE ALL ON FUNCTION public.tekron_event_notify_reg_ids(uuid) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_app') THEN
    GRANT EXECUTE ON FUNCTION public.tekron_event_notify_reg_ids(uuid) TO "nst_app";
  END IF;
END
$$;
