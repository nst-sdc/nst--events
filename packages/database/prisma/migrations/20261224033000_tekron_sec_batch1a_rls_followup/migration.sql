-- Security Hardening Batch 1A: RLS Follow-up and Certificate Verification Privacy.
-- Fixes:
--   1. Remove revoke_reason from public.tekron_verify_certificate(uuid) so private free-text
--      revocation reasons are never exposed on the unauthenticated verification endpoint.
--   2. Fix event_results UPDATE RLS tautology (ec.event_id = ec.event_id -> ec.event_id = event_results.event_id)
--      in both USING and WITH CHECK clauses.
--   3. Fix event_clubs INSERT and DELETE RLS tautologies (primary_ec.event_id = primary_ec.event_id ->
--      primary_ec.event_id = event_clubs.event_id), and remove the unscoped club-role INSERT branch
--      so a club cannot attach itself to another club's event.

-- 1. Drop and recreate tekron_verify_certificate(uuid) without revoke_reason.
DROP FUNCTION IF EXISTS public.tekron_verify_certificate(uuid);
CREATE FUNCTION public.tekron_verify_certificate(p_cert_id uuid)
RETURNS TABLE (
  id uuid,
  name_snapshot text,
  event_title text,
  event_start_time timestamp with time zone,
  kind public."CertificateKind",
  placement_label text,
  issued_at timestamp with time zone,
  revoked_at timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT
    c.id,
    c.name_snapshot,
    e.title AS event_title,
    e.start_time AS event_start_time,
    c.kind,
    c.placement_label,
    c.issued_at,
    c.revoked_at
  FROM public.certificates c
  JOIN public.events e ON e.id = c.event_id
  WHERE c.id = p_cert_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.tekron_verify_certificate(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_verify_certificate(uuid) TO nst_app;

-- 2. Fix cross-club event_results UPDATE authorization in both USING and WITH CHECK.
DROP POLICY IF EXISTS "Allow UPDATE on event_results" ON public.event_results;
CREATE POLICY "Allow UPDATE on event_results" ON public.event_results
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM public.event_clubs ec
      WHERE ec.event_id = event_results.event_id
        AND public.has_club_role(
          ec.club_id,
          public.current_user_id(),
          ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text]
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
      WHERE ec.event_id = event_results.event_id
        AND public.has_club_role(
          ec.club_id,
          public.current_user_id(),
          ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text]
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])
    )
  );

-- 3. Fix event_clubs INSERT and DELETE RLS correlations to the target row.
--    INSERT drops the unscoped has_club_role(club_id, ...) branch so a club admin cannot attach
--    their own club to another club's event; event creators (for initial event_clubs creation),
--    managers of the event's existing primary club (for collaborator management), and global admins
--    retain access.
DROP POLICY IF EXISTS "Allow INSERT on event_clubs" ON public.event_clubs;
CREATE POLICY "Allow INSERT on event_clubs" ON public.event_clubs
  FOR INSERT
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

--    DELETE keeps has_club_role(club_id, ...) so a collaborating club may remove its own row,
--    while correlating primary_ec.event_id to event_clubs.event_id so clubs cannot remove
--    associations from unrelated events.
DROP POLICY IF EXISTS "Allow DELETE on event_clubs" ON public.event_clubs;
CREATE POLICY "Allow DELETE on event_clubs" ON public.event_clubs
  FOR DELETE
  USING (
    public.has_club_role(
      club_id,
      public.current_user_id(),
      ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]
    )
    OR EXISTS (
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

