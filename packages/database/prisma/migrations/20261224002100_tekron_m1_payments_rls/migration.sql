-- Tekron M1 Critical Fix: Scoped INSERT and UPDATE RLS policies on payments.
-- Previously only SELECT policies existed for nst_app, causing createOrder,
-- confirmPayment (SELECT ... FOR UPDATE -> 404), and handleWebhook to fail
-- under least-privilege nst_app.

DROP POLICY IF EXISTS "payments_insert" ON "payments";
CREATE POLICY "payments_insert" ON "payments"
  FOR INSERT
  WITH CHECK (
    (current_setting('app.global_role', true) = 'PLATFORM_ADMIN')
    OR EXISTS (
      SELECT 1 FROM public.event_registrations r
      WHERE r.id = payments.registration_id
        AND r.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    )
  );

DROP POLICY IF EXISTS "payments_update" ON "payments";
CREATE POLICY "payments_update" ON "payments"
  FOR UPDATE
  USING (
    (current_setting('app.global_role', true) = 'PLATFORM_ADMIN')
    OR EXISTS (
      SELECT 1 FROM public.event_registrations r
      WHERE r.id = payments.registration_id
        AND r.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    )
  )
  WITH CHECK (
    (current_setting('app.global_role', true) = 'PLATFORM_ADMIN')
    OR EXISTS (
      SELECT 1 FROM public.event_registrations r
      WHERE r.id = payments.registration_id
        AND r.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    )
  );
