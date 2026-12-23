-- Tekron 3.0 Milestone 8: Aggregate-only checked-in counter for SRC Command Centre
-- (zero PII, zero row IDs, strictly SRC_2YR / SRC_1YR / legacy SRC).

CREATE OR REPLACE FUNCTION public.tekron_event_checked_in_count(p_event_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COUNT(*)::int
  FROM public.event_registrations r
  JOIN public.events e ON e.id = r.event_id
  WHERE r.event_id = p_event_id
    AND r.deleted_at IS NULL
    AND r.checked_in_at IS NOT NULL
    AND public.is_src(e.fest_id);
$$;

REVOKE ALL ON FUNCTION public.tekron_event_checked_in_count(uuid) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_app') THEN
    GRANT EXECUTE ON FUNCTION public.tekron_event_checked_in_count(uuid) TO "nst_app";
  END IF;
END
$$;
