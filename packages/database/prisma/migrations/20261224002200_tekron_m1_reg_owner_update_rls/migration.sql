-- Tekron M1 Critical Fix: Allow registration owner and system webhook context
-- to UPDATE (and SELECT ... FOR UPDATE) event_registrations under nst_app.
-- Previously only club/platform admins could UPDATE, causing participant
-- confirmPayment to fail with 404 Resource not found.

DROP POLICY IF EXISTS "Allow owner UPDATE on event_registrations" ON "event_registrations";
CREATE POLICY "Allow owner UPDATE on event_registrations" ON "event_registrations"
  FOR UPDATE
  USING (
    (user_id = current_user_id())
    OR (current_setting('app.global_role', true) = 'PLATFORM_ADMIN')
  )
  WITH CHECK (
    (user_id = current_user_id())
    OR (current_setting('app.global_role', true) = 'PLATFORM_ADMIN')
  );
