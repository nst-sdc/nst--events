-- Prism Mobile v3.6.0 Security Closure: Teams Hub Least-Privilege RLS & Authorized Roster RPCs
-- Remediates SEC-TEAM-01 (teammates hidden by event_registrations RLS & private-leader Prisma 404/500)
-- and SEC-TEAM-02 (overly broad Allow SELECT on teams across non-published / draft / deleted events).
-- Strictly additive: does NOT weaken event_registrations or users SELECT RLS policies.

-- 1. Non-recursive team membership helper (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.is_team_member(p_team_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
  SELECT CASE
    WHEN p_team_id IS NULL OR p_user_id IS NULL THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.teams t
      WHERE t.id = p_team_id
        AND t.deleted_at IS NULL
        AND (
          t.leader_id = p_user_id
          OR EXISTS (
            SELECT 1
            FROM public.event_registrations er
            WHERE er.team_id = t.id
              AND er.user_id = p_user_id
              AND er.deleted_at IS NULL
          )
        )
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.is_team_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_team_member(uuid, uuid) TO nst_app;

-- 2. Event-level team metadata visibility helper (SECURITY DEFINER)
-- Allows viewing team metadata only for PUBLISHED/ARCHIVED campus events,
-- or when caller is event creator, authorized club organizer, or global admin.
CREATE OR REPLACE FUNCTION public.can_view_team_event(p_event_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
  SELECT CASE
    WHEN p_event_id IS NULL OR p_user_id IS NULL THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = p_event_id
        AND e.deleted_at IS NULL
        AND (
          e.state IN ('PUBLISHED', 'ARCHIVED')
          OR e.created_by = p_user_id
          OR EXISTS (
            SELECT 1
            FROM public.event_clubs ec
            WHERE ec.event_id = e.id
              AND public.has_club_role(ec.club_id, p_user_id, ARRAY['CLUB_ADMIN', 'CORE_MEMBER', 'FACULTY_MENTOR'])
          )
          OR public.current_user_global_role() IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
        )
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.can_view_team_event(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_team_event(uuid, uuid) TO nst_app;

-- 3. Strict roster authorization helper (SECURITY DEFINER)
-- Only team leader, active team members, event creators, event organizers, and global admins may read a team's roster.
CREATE OR REPLACE FUNCTION public.can_view_team_roster(p_team_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
  SELECT CASE
    WHEN p_team_id IS NULL OR p_user_id IS NULL THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.teams t
      WHERE t.id = p_team_id
        AND t.deleted_at IS NULL
        AND (
          t.leader_id = p_user_id
          OR public.is_team_member(t.id, p_user_id)
          OR EXISTS (
            SELECT 1
            FROM public.events e
            WHERE e.id = t.event_id
              AND e.deleted_at IS NULL
              AND e.created_by = p_user_id
          )
          OR EXISTS (
            SELECT 1
            FROM public.event_clubs ec
            WHERE ec.event_id = t.event_id
              AND public.has_club_role(ec.club_id, p_user_id, ARRAY['CLUB_ADMIN', 'CORE_MEMBER', 'FACULTY_MENTOR'])
          )
          OR public.current_user_global_role() IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
        )
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.can_view_team_roster(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_team_roster(uuid, uuid) TO nst_app;

-- 4. Tighten SELECT RLS on public.teams (SEC-TEAM-02 remediation)
-- Replaces broad `current_user_id() IS NOT NULL` with non-deleted, event-scoped or membership-scoped check.
DROP POLICY IF EXISTS "Allow SELECT on teams" ON public.teams;
CREATE POLICY "Allow SELECT on teams" ON public.teams
  FOR SELECT USING (
    public.current_user_id() IS NOT NULL
    AND deleted_at IS NULL
    AND (
      leader_id = public.current_user_id()
      OR public.is_team_member(id, public.current_user_id())
      OR public.can_view_team_event(event_id, public.current_user_id())
    )
  );

-- 5. Batched authorized member counts RPC (no PII, respects team visibility)
CREATE OR REPLACE FUNCTION public.get_team_member_counts(p_team_ids uuid[])
RETURNS TABLE(team_id uuid, member_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
  SELECT
    t.id AS team_id,
    COUNT(er.id)::integer AS member_count
  FROM public.teams t
  LEFT JOIN public.event_registrations er
    ON er.team_id = t.id
    AND er.deleted_at IS NULL
  WHERE public.current_user_id() IS NOT NULL
    AND p_team_ids IS NOT NULL
    AND t.id = ANY(p_team_ids)
    AND t.deleted_at IS NULL
    AND (
      t.leader_id = public.current_user_id()
      OR public.is_team_member(t.id, public.current_user_id())
      OR public.can_view_team_event(t.event_id, public.current_user_id())
    )
  GROUP BY t.id;
$$;

REVOKE ALL ON FUNCTION public.get_team_member_counts(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_team_member_counts(uuid[]) TO nst_app;

-- 6. Batched privacy-safe leader display names RPC (prevents private-leader Prisma 404/500)
-- Reveals leader full_name only when caller is authorized for roster OR leader profile is public under existing rules.
CREATE OR REPLACE FUNCTION public.get_team_leader_display_names(p_team_ids uuid[])
RETURNS TABLE(team_id uuid, leader_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
  SELECT
    t.id AS team_id,
    CASE
      WHEN public.can_view_team_roster(t.id, public.current_user_id())
        OR u.id = public.current_user_id()
        OR public.is_student_profile_public(u.id)
        OR public.is_published_project_participant(u.id)
        OR public.is_published_result_winner(u.id)
      THEN COALESCE(u.full_name, 'Team Leader')
      ELSE 'Team Leader'
    END AS leader_name
  FROM public.teams t
  LEFT JOIN public.users u ON u.id = t.leader_id
  WHERE public.current_user_id() IS NOT NULL
    AND p_team_ids IS NOT NULL
    AND t.id = ANY(p_team_ids)
    AND t.deleted_at IS NULL
    AND (
      t.leader_id = public.current_user_id()
      OR public.is_team_member(t.id, public.current_user_id())
      OR public.can_view_team_event(t.event_id, public.current_user_id())
    );
$$;

REVOKE ALL ON FUNCTION public.get_team_leader_display_names(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_team_leader_display_names(uuid[]) TO nst_app;

-- 7. Batched authorized team roster projection RPC (SEC-TEAM-01 remediation)
-- Returns strictly (team_id, user_id, full_name, registration_status) ONLY for authorized viewers
-- (team leader, active team members, event organizers, global admins). Non-members and anonymous callers get 0 rows.
CREATE OR REPLACE FUNCTION public.get_authorized_team_rosters(p_team_ids uuid[])
RETURNS TABLE(
  team_id uuid,
  user_id uuid,
  full_name text,
  registration_status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
  SELECT
    er.team_id,
    er.user_id,
    COALESCE(u.full_name, 'Unknown') AS full_name,
    er.registration_status::text AS registration_status
  FROM public.teams t
  INNER JOIN public.event_registrations er
    ON er.team_id = t.id
    AND er.deleted_at IS NULL
  LEFT JOIN public.users u
    ON u.id = er.user_id
  WHERE public.current_user_id() IS NOT NULL
    AND p_team_ids IS NOT NULL
    AND t.id = ANY(p_team_ids)
    AND t.deleted_at IS NULL
    AND public.can_view_team_roster(t.id, public.current_user_id())
  ORDER BY er.registered_at ASC, er.id ASC;
$$;

REVOKE ALL ON FUNCTION public.get_authorized_team_rosters(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_authorized_team_rosters(uuid[]) TO nst_app;

-- 8. Harden legacy get_team_members helper execution permissions & search_path
ALTER FUNCTION public.get_team_members(uuid) SET search_path TO 'public', 'pg_catalog';
REVOKE ALL ON FUNCTION public.get_team_members(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_team_members(uuid) TO nst_app;

