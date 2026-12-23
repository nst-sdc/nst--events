-- Tekron 3.0 Milestone 5: Prize handover audit columns, certificate revocation metadata, result withdrawal status, and post-event feedback.

ALTER TYPE "FestResultStatus" ADD VALUE IF NOT EXISTS 'WITHDRAWN';

ALTER TABLE "fest_result_entries"
  ADD COLUMN IF NOT EXISTS "handover_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "handover_by" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "handover_note" TEXT;

ALTER TABLE "certificates"
  ADD COLUMN IF NOT EXISTS "revoked_by" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "revoke_reason" TEXT;

CREATE TABLE IF NOT EXISTS "event_feedback" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "rating" INTEGER NOT NULL CHECK ("rating" BETWEEN 1 AND 5),
  "comment" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "event_feedback_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "event_feedback_event_id_user_id_key" ON "event_feedback"("event_id", "user_id");
CREATE INDEX IF NOT EXISTS "event_feedback_event_id_idx" ON "event_feedback"("event_id");

ALTER TABLE "event_feedback" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "event_feedback_self" ON "event_feedback";
CREATE POLICY "event_feedback_self" ON "event_feedback"
  FOR ALL USING (
    current_setting('app.user_id', true) = user_id::text
    OR current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
  );
