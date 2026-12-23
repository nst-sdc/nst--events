-- Tekron 3.0 Prompt 6.8 (from /ponytail-audit):
-- Aggregate-only SECURITY DEFINER helpers so team creation and team join enforce
-- exact capacity, team size, and leader-confirmation checks under owner-only RLS
-- on event_registrations without exposing any participant rows or PII.

CREATE OR REPLACE FUNCTION public.tekron_event_active_team_count(p_event_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COUNT(DISTINCT team_id)::int
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND team_id IS NOT NULL
    AND deleted_at IS NULL
    AND (
      registration_status = 'REGISTERED'
      OR (registration_status = 'PENDING_PAYMENT' AND hold_expires_at > NOW())
    );
$$;

CREATE OR REPLACE FUNCTION public.tekron_team_active_member_count(p_team_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COUNT(*)::int
  FROM public.event_registrations
  WHERE team_id = p_team_id
    AND deleted_at IS NULL
    AND registration_status = 'REGISTERED';
$$;

CREATE OR REPLACE FUNCTION public.tekron_team_has_confirmed_reg(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.event_registrations
    WHERE team_id = p_team_id
      AND deleted_at IS NULL
      AND registration_status = 'REGISTERED'
  );
$$;

REVOKE ALL ON FUNCTION public.tekron_event_active_team_count(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tekron_team_active_member_count(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tekron_team_has_confirmed_reg(uuid) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_app') THEN
    GRANT EXECUTE ON FUNCTION public.tekron_event_active_team_count(uuid) TO "nst_app";
    GRANT EXECUTE ON FUNCTION public.tekron_team_active_member_count(uuid) TO "nst_app";
    GRANT EXECUTE ON FUNCTION public.tekron_team_has_confirmed_reg(uuid) TO "nst_app";
  END IF;
END
$$;
