-- Forward migration: enable least-privilege RLS on public.event_audience_batches
-- and restore INSERT/DELETE to nst_app strictly for authorized event managers.
-- Fixes regression from 20261224003400_tekron_m63_role_boundaries which revoked
-- INSERT/DELETE assuming no backend write path existed, breaking events.saveAudience.
BEGIN;

ALTER TABLE public.event_audience_batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow SELECT on event_audience_batches"
  ON public.event_audience_batches
  FOR SELECT
  USING (true);

CREATE POLICY "Allow INSERT on event_audience_batches"
  ON public.event_audience_batches
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = event_audience_batches.event_id
        AND (
          (
            e.state = 'DRAFT'::public."EventState"
            AND EXISTS (
              SELECT 1
              FROM public.event_clubs ec
              WHERE ec.event_id = e.id
                AND ec.is_primary = true
                AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])
            )
          )
          OR EXISTS (
            SELECT 1
            FROM public.event_clubs ec
            WHERE ec.event_id = e.id
              AND ec.is_primary = true
              AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])
          )
          OR EXISTS (
            SELECT 1
            FROM public.users u
            WHERE u.id = public.current_user_id()
              AND u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])
          )
        )
    )
  );

CREATE POLICY "Allow DELETE on event_audience_batches"
  ON public.event_audience_batches
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = event_audience_batches.event_id
        AND (
          (
            e.state = 'DRAFT'::public."EventState"
            AND EXISTS (
              SELECT 1
              FROM public.event_clubs ec
              WHERE ec.event_id = e.id
                AND ec.is_primary = true
                AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])
            )
          )
          OR EXISTS (
            SELECT 1
            FROM public.event_clubs ec
            WHERE ec.event_id = e.id
              AND ec.is_primary = true
              AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])
          )
          OR EXISTS (
            SELECT 1
            FROM public.users u
            WHERE u.id = public.current_user_id()
              AND u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])
          )
        )
    )
  );

GRANT INSERT, DELETE ON public.event_audience_batches TO nst_app;

COMMIT;

