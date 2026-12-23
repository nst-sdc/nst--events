-- Tekron 3.0 Milestone 7.1 Final Closure:
-- Narrow SECURITY DEFINER helper returning ONLY active event_staff.user_id UUIDs
-- for SCHEDULE_VENUE_CHANGE notifications (zero PII, revoked/inactive excluded).

CREATE OR REPLACE FUNCTION public.tekron_event_notify_staff_ids(p_event_id uuid)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT es.user_id
  FROM public.event_staff es
  JOIN public.events e ON e.id = es.event_id
  WHERE es.event_id = p_event_id
    AND es.active = true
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

REVOKE ALL ON FUNCTION public.tekron_event_notify_staff_ids(uuid) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_app') THEN
    GRANT EXECUTE ON FUNCTION public.tekron_event_notify_staff_ids(uuid) TO "nst_app";
  END IF;
END
$$;
