-- Tekron 3.0 Milestone 7: Staff Authorization Foundation
-- 1. Extend FestRole enum with explicit seniority roles SRC_2YR and SRC_1YR.
--    Legacy SRC rows remain untouched and map to SRC_1YR in the central policy engine
--    (never auto-promoted to SRC_2YR; seniority is an explicit administrative appointment).
-- 2. Add explicit delegation flags on fest_members and event_staff.

ALTER TYPE "FestRole" ADD VALUE IF NOT EXISTS 'SRC_2YR';
ALTER TYPE "FestRole" ADD VALUE IF NOT EXISTS 'SRC_1YR';

ALTER TABLE "fest_members"
  ADD COLUMN IF NOT EXISTS "can_manage_volunteers" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "can_checkin_dept" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "can_swag_dept" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "event_staff"
  ADD COLUMN IF NOT EXISTS "can_swag" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "fest_members_fest_user_active_idx"
  ON "fest_members"("fest_id", "user_id", "active");

CREATE INDEX IF NOT EXISTS "event_staff_event_user_active_idx"
  ON "event_staff"("event_id", "user_id", "active");
