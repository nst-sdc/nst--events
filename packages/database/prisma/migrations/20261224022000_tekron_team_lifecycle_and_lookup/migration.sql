-- Feature 12 follow-up:
-- 1) RLS-safe helper to keep teams.status aligned with team_min across create, join, and cancel.
-- 2) Ensure cancelled/deleted/inactive teams never appear as valid results in tekron_lookup_team_by_code,
--    and expose a zero-PII status check so the API returns a clear inactive-team error.

CREATE OR REPLACE FUNCTION public.tekron_sync_team_status(p_team_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_status text;
  v_deleted_at timestamptz;
  v_team_min integer;
  v_member_count integer;
  v_next_status text;
BEGIN
  SELECT t.status::text, t.deleted_at, e.team_min
    INTO v_status, v_deleted_at, v_team_min
  FROM public.teams t
  JOIN public.events e ON e.id = t.event_id
  WHERE t.id = p_team_id
  FOR UPDATE OF t;

  IF NOT FOUND OR v_deleted_at IS NOT NULL OR v_status NOT IN ('FORMING', 'REGISTERED') THEN
    RETURN COALESCE(v_status, '');
  END IF;

  SELECT COUNT(*)::int
    INTO v_member_count
  FROM public.event_registrations r
  WHERE r.team_id = p_team_id
    AND r.deleted_at IS NULL
    AND r.registration_status = 'REGISTERED';

  IF v_member_count >= COALESCE(v_team_min, 1) THEN
    v_next_status := 'REGISTERED';
  ELSE
    v_next_status := 'FORMING';
  END IF;

  IF v_status IS DISTINCT FROM v_next_status THEN
    UPDATE public.teams
       SET status = v_next_status::public."TeamStatus"
     WHERE id = p_team_id;
  END IF;

  RETURN v_next_status;
END;
$$;

REVOKE ALL ON FUNCTION public.tekron_sync_team_status(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_sync_team_status(uuid) TO nst_app;

-- Exclude cancelled/waitlisted/deleted teams from valid join-code lookup results.
CREATE OR REPLACE FUNCTION public.tekron_lookup_team_by_code(p_event_id uuid, p_join_code text)
RETURNS TABLE(team_id uuid, team_name text, leader_name text, member_count integer, team_max integer, leader_confirmed boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
  SELECT
    t.id,
    t.name,
    u.full_name,
    public.tekron_team_active_member_count(t.id),
    e.team_max,
    public.tekron_team_has_confirmed_reg(t.id)
  FROM public.teams t
  JOIN public.events e ON e.id = t.event_id
  JOIN public.users u ON u.id = t.leader_id AND u.deleted_at IS NULL
  WHERE t.event_id = p_event_id
    AND t.join_code = upper(btrim(p_join_code))
    AND t.deleted_at IS NULL
    AND t.status IN ('FORMING', 'REGISTERED')
    AND e.deleted_at IS NULL
    AND e.fest_visibility = 'PUBLISHED'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.tekron_lookup_team_by_code(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_lookup_team_by_code(uuid, text) TO nst_app;

-- Zero-PII check so lookupTeamByCode can distinguish non-existent vs inactive/deleted team codes.
CREATE OR REPLACE FUNCTION public.tekron_team_code_is_inactive(p_event_id uuid, p_join_code text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teams t
    JOIN public.events e ON e.id = t.event_id
    WHERE t.event_id = p_event_id
      AND t.join_code = upper(btrim(p_join_code))
      AND e.deleted_at IS NULL
      AND e.fest_visibility = 'PUBLISHED'
      AND (t.deleted_at IS NOT NULL OR t.status NOT IN ('FORMING', 'REGISTERED'))
  );
$$;

REVOKE ALL ON FUNCTION public.tekron_team_code_is_inactive(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_team_code_is_inactive(uuid, text) TO nst_app;

