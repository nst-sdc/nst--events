-- Forward migration: enable least-privilege RLS on academic_programs and academic_batches
-- Allows public/campus SELECT reads while restricting INSERT/UPDATE strictly to PLATFORM_ADMIN.
-- DELETE remains revoked from nst_app (20261224003400_tekron_m63_role_boundaries).
BEGIN;

ALTER TABLE public.academic_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow SELECT on academic_programs"
  ON public.academic_programs
  FOR SELECT
  USING (true);

CREATE POLICY "Allow PLATFORM_ADMIN INSERT on academic_programs"
  ON public.academic_programs
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"
    )
  );

CREATE POLICY "Allow PLATFORM_ADMIN UPDATE on academic_programs"
  ON public.academic_programs
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"
    )
  );

CREATE POLICY "Allow SELECT on academic_batches"
  ON public.academic_batches
  FOR SELECT
  USING (true);

CREATE POLICY "Allow PLATFORM_ADMIN INSERT on academic_batches"
  ON public.academic_batches
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"
    )
  );

CREATE POLICY "Allow PLATFORM_ADMIN UPDATE on academic_batches"
  ON public.academic_batches
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"
    )
  );

COMMIT;

