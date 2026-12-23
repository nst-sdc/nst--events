-- Tekron 3.0 Prompt 3: Server-side Registration Intent Engine (zero premature seat reservation).

CREATE TABLE IF NOT EXISTS "registration_intents" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
  "user_id" UUID REFERENCES "users"("id") ON DELETE CASCADE,
  "action" TEXT NOT NULL CHECK ("action" IN ('INDIVIDUAL', 'CREATE_TEAM', 'JOIN_TEAM')),
  "registration_type" "RegistrationType" NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'AWAITING_AUTH' CHECK ("status" IN ('AWAITING_AUTH', 'CLAIMED', 'COMPLETED', 'EXPIRED', 'CANCELLED')),
  "team_name" TEXT,
  "registration_id" UUID REFERENCES "event_registrations"("id") ON DELETE SET NULL,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "claimed_at" TIMESTAMPTZ(6),
  "consumed_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "registration_intents_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "registration_intents_user_status_idx" ON "registration_intents"("user_id", "status");
CREATE INDEX IF NOT EXISTS "registration_intents_expires_at_idx" ON "registration_intents"("expires_at");

ALTER TABLE "registration_intents" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "registration_intents_self" ON "registration_intents";
CREATE POLICY "registration_intents_self" ON "registration_intents"
  FOR ALL USING (
    (user_id IS NOT NULL AND current_setting('app.user_id', true) = user_id::text)
    OR current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
  );
