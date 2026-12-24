-- Security Hardening Batch 1B: Remaining Event-Level RLS Correlations.
-- Fixes the last three event_id self-comparison tautologies in public RLS policies:
--   1. public.event_clubs "Allow UPDATE on event_clubs"
--      - Correlate primary_ec.event_id = event_clubs.event_id in both USING and WITH CHECK.
--      - Drop the unscoped has_club_role(club_id, ...) branch from both USING and WITH CHECK
--        (matching Batch 1A's "Allow INSERT on event_clubs") so a club cannot reassign its
--        own row onto another club's event or promote itself to primary on a collaborated event.
--   2. public.attendance_sessions "Allow INSERT on attendance_sessions"
--      - Correlate ec.event_id = attendance_sessions.event_id in WITH CHECK.
--   3. public.attendance_sessions "Allow UPDATE on attendance_sessions"
--      - Correlate ec.event_id = attendance_sessions.event_id in both USING and WITH CHECK.

-- 1. Fix event_clubs UPDATE RLS correlation and close cross-event reassignment/self-promotion.
DROP POLICY IF EXISTS "Allow UPDATE on event_clubs" ON public.event_clubs;
CREATE POLICY "Allow UPDATE on event_clubs" ON public.event_clubs
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = event_clubs.event_id
        AND e.created_by = public.current_user_id()
    )
    OR EXISTS (
      SELECT 1
      FROM public.event_clubs primary_ec
      WHERE primary_ec.event_id = event_clubs.event_id
        AND primary_ec.is_primary = true
        AND public.has_club_role(
          primary_ec.club_id,
          public.current_user_id(),
          ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = event_clubs.event_id
        AND e.created_by = public.current_user_id()
    )
    OR EXISTS (
      SELECT 1
      FROM public.event_clubs primary_ec
      WHERE primary_ec.event_id = event_clubs.event_id
        AND primary_ec.is_primary = true
        AND public.has_club_role(
          primary_ec.club_id,
          public.current_user_id(),
          ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])
    )
  );

-- 2. Fix attendance_sessions INSERT RLS correlation.
DROP POLICY IF EXISTS "Allow INSERT on attendance_sessions" ON public.attendance_sessions;
CREATE POLICY "Allow INSERT on attendance_sessions" ON public.attendance_sessions
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.event_clubs ec
      WHERE ec.event_id = attendance_sessions.event_id
        AND ec.is_primary = true
        AND public.has_club_role(
          ec.club_id,
          public.current_user_id(),
          ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])
    )
  );

-- 3. Fix attendance_sessions UPDATE RLS correlation in both USING and WITH CHECK.
DROP POLICY IF EXISTS "Allow UPDATE on attendance_sessions" ON public.attendance_sessions;
CREATE POLICY "Allow UPDATE on attendance_sessions" ON public.attendance_sessions
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM public.event_clubs ec
      WHERE ec.event_id = attendance_sessions.event_id
        AND ec.is_primary = true
        AND public.has_club_role(
          ec.club_id,
          public.current_user_id(),
          ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.event_clubs ec
      WHERE ec.event_id = attendance_sessions.event_id
        AND ec.is_primary = true
        AND public.has_club_role(
          ec.club_id,
          public.current_user_id(),
          ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])
    )
  );

