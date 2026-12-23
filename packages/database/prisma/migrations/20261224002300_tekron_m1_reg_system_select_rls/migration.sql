-- Tekron M1 Critical Fix: Allow system webhook context (app.global_role = 'PLATFORM_ADMIN')
-- to SELECT event_registrations under nst_app during HMAC-verified payment webhooks.

DROP POLICY IF EXISTS "Allow system SELECT on event_registrations" ON "event_registrations";
CREATE POLICY "Allow system SELECT on event_registrations" ON "event_registrations"
  FOR SELECT
  USING (current_setting('app.global_role', true) = 'PLATFORM_ADMIN');
