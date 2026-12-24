BEGIN;

-- Narrowly scoped team roster lookup for a team's own members/leader.
-- Exposes ONLY full_name, is_leader, status, and joined_at — never email, phone, or user_id.
CREATE OR REPLACE FUNCTION public.tekron_my_team_members(p_team_id uuid)
RETURNS TABLE (
  full_name text,
  is_leader boolean,
  status text,
  joined_at timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT
    u.full_name,
    (t.leader_id = r.user_id) AS is_leader,
    r.registration_status::text AS status,
    r.registered_at AS joined_at
  FROM public.teams t
  JOIN public.event_registrations r
    ON r.team_id = t.id
   AND r.deleted_at IS NULL
   AND r.registration_status IN ('REGISTERED', 'PENDING_PAYMENT')
  JOIN public.users u
    ON u.id = r.user_id
   AND u.deleted_at IS NULL
  WHERE t.id = p_team_id
    AND t.deleted_at IS NULL
    AND (
      t.leader_id = public.current_user_id()
      OR EXISTS (
        SELECT 1
        FROM public.event_registrations mine
        WHERE mine.team_id = t.id
          AND mine.user_id = public.current_user_id()
          AND mine.deleted_at IS NULL
          AND mine.registration_status IN ('REGISTERED', 'PENDING_PAYMENT')
      )
    )
  ORDER BY (t.leader_id = r.user_id) DESC, r.registered_at ASC;
$$;

REVOKE ALL ON FUNCTION public.tekron_my_team_members(uuid) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_my_team_members(uuid) TO nst_app;

COMMIT;


-- Safe preview of a team before joining via join code (exposes zero email, phone, or user_id).
CREATE OR REPLACE FUNCTION public.tekron_lookup_team_by_code(p_event_id uuid, p_join_code text)
RETURNS TABLE (
  team_id uuid,
  team_name text,
  leader_name text,
  member_count integer,
  team_max integer,
  leader_confirmed boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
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
    AND e.deleted_at IS NULL
    AND e.fest_visibility = 'PUBLISHED'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.tekron_lookup_team_by_code(uuid, text) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_lookup_team_by_code(uuid, text) TO nst_app;
