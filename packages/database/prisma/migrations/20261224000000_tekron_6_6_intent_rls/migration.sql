-- Tekron 3.0 Prompt 6.6: Fix registration_intents RLS for guest creation & atomic claiming
-- under least-privilege nst_app runtime role without weakening cross-user isolation.

DROP POLICY IF EXISTS "registration_intents_self" ON "registration_intents";
DROP POLICY IF EXISTS "registration_intents_guest_insert" ON "registration_intents";
DROP POLICY IF EXISTS "registration_intents_unclaimed_select" ON "registration_intents";
DROP POLICY IF EXISTS "registration_intents_claim" ON "registration_intents";

-- Owners and platform admins have full access to their own claimed intents only.
CREATE POLICY "registration_intents_self" ON "registration_intents"
  FOR ALL
  USING (
    (user_id IS NOT NULL AND current_setting('app.user_id', true) = user_id::text)
    OR current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
  )
  WITH CHECK (
    (user_id IS NOT NULL AND current_setting('app.user_id', true) = user_id::text)
    OR current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
  );

-- Guests may create unclaimed intents (no PII); authenticated users may create their own.
CREATE POLICY "registration_intents_guest_insert" ON "registration_intents"
  FOR INSERT
  WITH CHECK (
    (user_id IS NULL AND status = 'AWAITING_AUTH')
    OR (user_id IS NOT NULL AND current_setting('app.user_id', true) = user_id::text)
  );

-- Unclaimed intents (no PII) may be read by UUID during the claim flow.
CREATE POLICY "registration_intents_unclaimed_select" ON "registration_intents"
  FOR SELECT
  USING (user_id IS NULL);

-- Authenticated users may atomically claim an unclaimed AWAITING_AUTH intent as themselves.
CREATE POLICY "registration_intents_claim" ON "registration_intents"
  FOR UPDATE
  USING (user_id IS NULL AND status = 'AWAITING_AUTH')
  WITH CHECK (
    user_id IS NOT NULL
    AND current_setting('app.user_id', true) = user_id::text
  );
