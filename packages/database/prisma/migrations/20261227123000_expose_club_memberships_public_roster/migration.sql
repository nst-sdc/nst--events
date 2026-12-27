-- Expose active club roster memberships publicly so non-members see all active
-- members on club pages (name + role via public_profiles). Student profile pages
-- continue to enforce student_profiles.section_visibility->>'clubs' inside
-- get_public_student_clubs.
DROP POLICY IF EXISTS "Allow members and admins to SELECT club_memberships" ON public.club_memberships;

CREATE POLICY "Allow members and admins to SELECT club_memberships"
  ON public.club_memberships
  FOR SELECT
  USING (
    deleted_at IS NULL
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])
    )
    OR (
      public.current_user_id() IS NOT NULL
      AND public.has_club_role(club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text])
    )
  );
