-- Tekron 3.0 Foundation Migration (Additive, Forward-Only, RLS-Enforced)

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. Enum Updates & New Enums
ALTER TYPE "GlobalRole" ADD VALUE IF NOT EXISTS 'PARTICIPANT';
ALTER TYPE "RegistrationStatus" ADD VALUE IF NOT EXISTS 'PENDING_PAYMENT';
ALTER TYPE "RegistrationStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';

DO $$ BEGIN
  CREATE TYPE "FestStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "FestRole" AS ENUM ('SRC', 'HEAD', 'SUBHEAD', 'VOLUNTEER');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "TekronEventVisibility" AS ENUM ('HIDDEN', 'PUBLISHED', 'ENDED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "TekronRegState" AS ENUM ('OPEN', 'CLOSED', 'SCHEDULED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "PaymentStatus" AS ENUM ('CREATED', 'PAID', 'FAILED', 'MISMATCH', 'DISPUTED', 'REFUND_PENDING', 'REFUNDED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "CheckInMethod" AS ENUM ('QR', 'MANUAL');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "FestResultKind" AS ENUM ('SHORTLIST', 'FINAL');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "FestResultStatus" AS ENUM ('DRAFT', 'PUBLISHED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "PointsSource" AS ENUM ('PARTICIPATION', 'RESULT', 'ADJUSTMENT');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "CertificateKind" AS ENUM ('PARTICIPATION', 'WINNER');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 3. Core Fest & Staff Tables
CREATE TABLE IF NOT EXISTS "fests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "starts_at" TIMESTAMPTZ(6) NOT NULL,
  "ends_at" TIMESTAMPTZ(6) NOT NULL,
  "venue" TEXT NOT NULL,
  "status" "FestStatus" NOT NULL DEFAULT 'DRAFT',
  "theme" JSONB NOT NULL DEFAULT '{}',
  "about" TEXT,
  "contact_email" TEXT,
  "contact_phone" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fests_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "fests_slug_key" ON "fests"("slug");

CREATE TABLE IF NOT EXISTS "departments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "fest_id" UUID NOT NULL REFERENCES "fests"("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "archived" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "departments_fest_id_slug_key" ON "departments"("fest_id", "slug");

CREATE TABLE IF NOT EXISTS "fest_members" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "fest_id" UUID NOT NULL REFERENCES "fests"("id") ON DELETE CASCADE,
  "email" TEXT NOT NULL,
  "user_id" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "fest_role" "FestRole" NOT NULL,
  "department_id" UUID REFERENCES "departments"("id") ON DELETE SET NULL,
  "phone_visible" BOOLEAN NOT NULL DEFAULT true,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fest_members_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "fest_members_unique_role" ON "fest_members"("fest_id", "email", "fest_role", "department_id");
CREATE INDEX IF NOT EXISTS "fest_members_user_id_idx" ON "fest_members"("user_id");
CREATE INDEX IF NOT EXISTS "fest_members_email_idx" ON "fest_members"("email");

-- 4. Extend Existing Tables (events, teams, event_registrations)
ALTER TABLE "events"
  ADD COLUMN IF NOT EXISTS "fest_id" UUID REFERENCES "fests"("id"),
  ADD COLUMN IF NOT EXISTS "department_id" UUID REFERENCES "departments"("id"),
  ADD COLUMN IF NOT EXISTS "fest_visibility" "TekronEventVisibility",
  ADD COLUMN IF NOT EXISTS "is_paid" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "price_paise" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS "refund_cutoff_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "waitlist_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "registration_state" "TekronRegState" NOT NULL DEFAULT 'OPEN',
  ADD COLUMN IF NOT EXISTS "team_min" INTEGER,
  ADD COLUMN IF NOT EXISTS "team_max" INTEGER,
  ADD COLUMN IF NOT EXISTS "has_results" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "cert_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "points_config" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "award_participation_points" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "content" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS "events_fest_id_idx" ON "events"("fest_id");
CREATE INDEX IF NOT EXISTS "events_department_id_idx" ON "events"("department_id");

ALTER TABLE "teams"
  ADD COLUMN IF NOT EXISTS "join_code" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "teams_event_id_join_code_key" ON "teams"("event_id", "join_code");

ALTER TABLE "event_registrations"
  ADD COLUMN IF NOT EXISTS "price_quoted_paise" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "waitlist_position" INTEGER,
  ADD COLUMN IF NOT EXISTS "hold_expires_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "ticket_code" TEXT,
  ADD COLUMN IF NOT EXISTS "ticket_secret" TEXT,
  ADD COLUMN IF NOT EXISTS "checked_in_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "swag_claimed_at" TIMESTAMPTZ(6);
CREATE UNIQUE INDEX IF NOT EXISTS "event_registrations_ticket_code_key" ON "event_registrations"("ticket_code");

-- 5. Remaining Fest Tables
CREATE TABLE IF NOT EXISTS "event_staff" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "added_by" UUID NOT NULL REFERENCES "users"("id"),
  "can_checkin" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "event_staff_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "event_staff_event_id_user_id_key" ON "event_staff"("event_id", "user_id");
CREATE INDEX IF NOT EXISTS "event_staff_user_id_idx" ON "event_staff"("user_id");

CREATE TABLE IF NOT EXISTS "sponsors" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "fest_id" UUID NOT NULL REFERENCES "fests"("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "logo_url" TEXT NOT NULL,
  "link" TEXT,
  "tier" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "visible" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sponsors_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "sponsors_fest_id_sort_order_idx" ON "sponsors"("fest_id", "sort_order");

CREATE TABLE IF NOT EXISTS "schedule_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "fest_id" UUID NOT NULL REFERENCES "fests"("id") ON DELETE CASCADE,
  "event_id" UUID REFERENCES "events"("id") ON DELETE SET NULL,
  "title" TEXT NOT NULL,
  "starts_at" TIMESTAMPTZ(6) NOT NULL,
  "ends_at" TIMESTAMPTZ(6) NOT NULL,
  "venue" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "visible" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "schedule_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "schedule_items_fest_id_starts_at_idx" ON "schedule_items"("fest_id", "starts_at");

CREATE TABLE IF NOT EXISTS "faq_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "fest_id" UUID NOT NULL REFERENCES "fests"("id") ON DELETE CASCADE,
  "question" TEXT NOT NULL,
  "answer" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "visible" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "faq_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "faq_items_fest_id_sort_order_idx" ON "faq_items"("fest_id", "sort_order");

CREATE TABLE IF NOT EXISTS "organisations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" TEXT NOT NULL,
  "normalized_name" TEXT NOT NULL,
  "alias_of_id" UUID REFERENCES "organisations"("id") ON DELETE SET NULL,
  "hidden" BOOLEAN NOT NULL DEFAULT false,
  "use_count" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organisations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "organisations_normalized_name_key" ON "organisations"("normalized_name");
CREATE INDEX IF NOT EXISTS "organisations_name_trgm_idx" ON "organisations" USING GIN ("normalized_name" gin_trgm_ops);

CREATE TABLE IF NOT EXISTS "participant_profiles" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "organisation_id" UUID REFERENCES "organisations"("id") ON DELETE SET NULL,
  "organisation_raw" TEXT,
  "phone" TEXT NOT NULL,
  "year_or_role" TEXT,
  "terms_version" INTEGER NOT NULL DEFAULT 1,
  "terms_accepted_at" TIMESTAMPTZ(6),
  "is_internal" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "participant_profiles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "participant_profiles_user_id_key" ON "participant_profiles"("user_id");
CREATE INDEX IF NOT EXISTS "participant_profiles_organisation_id_idx" ON "participant_profiles"("organisation_id");

CREATE TABLE IF NOT EXISTS "payments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "registration_id" UUID NOT NULL REFERENCES "event_registrations"("id") ON DELETE CASCADE,
  "gateway" TEXT NOT NULL,
  "gateway_order_id" TEXT NOT NULL,
  "gateway_payment_id" TEXT,
  "amount_paise" BIGINT NOT NULL,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
  "idempotency_key" TEXT NOT NULL,
  "webhook_event_ids" JSONB NOT NULL DEFAULT '[]',
  "raw" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "payments_gateway_order_id_key" ON "payments"("gateway_order_id");
CREATE UNIQUE INDEX IF NOT EXISTS "payments_idempotency_key_key" ON "payments"("idempotency_key");
CREATE INDEX IF NOT EXISTS "payments_registration_id_idx" ON "payments"("registration_id");
CREATE INDEX IF NOT EXISTS "payments_status_created_at_idx" ON "payments"("status", "created_at");

CREATE TABLE IF NOT EXISTS "check_ins" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "registration_id" UUID NOT NULL REFERENCES "event_registrations"("id") ON DELETE CASCADE,
  "method" "CheckInMethod" NOT NULL,
  "by_user_id" UUID NOT NULL REFERENCES "users"("id"),
  "device_id" TEXT,
  "client_time" TIMESTAMPTZ(6),
  "server_time" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "check_ins_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "check_ins_event_id_user_id_key" ON "check_ins"("event_id", "user_id");
CREATE INDEX IF NOT EXISTS "check_ins_event_id_server_time_idx" ON "check_ins"("event_id", "server_time");

CREATE TABLE IF NOT EXISTS "organiser_posts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "fest_id" UUID NOT NULL REFERENCES "fests"("id") ON DELETE CASCADE,
  "author_id" UUID NOT NULL REFERENCES "users"("id"),
  "body" TEXT NOT NULL,
  "pinned" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organiser_posts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "organiser_posts_fest_id_created_at_idx" ON "organiser_posts"("fest_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "issue_reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
  "reporter_id" UUID NOT NULL REFERENCES "users"("id"),
  "department_id" UUID REFERENCES "departments"("id") ON DELETE SET NULL,
  "body" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "issue_reports_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "issue_reports_event_id_status_idx" ON "issue_reports"("event_id", "status");

CREATE TABLE IF NOT EXISTS "fest_results" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
  "kind" "FestResultKind" NOT NULL,
  "status" "FestResultStatus" NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "published_by" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "published_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fest_results_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "fest_results_event_id_kind_version_key" ON "fest_results"("event_id", "kind", "version");

CREATE TABLE IF NOT EXISTS "fest_result_entries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "result_id" UUID NOT NULL REFERENCES "fest_results"("id") ON DELETE CASCADE,
  "placement" INTEGER,
  "label" TEXT,
  "user_id" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "team_id" UUID REFERENCES "teams"("id") ON DELETE SET NULL,
  "points_awarded" INTEGER NOT NULL DEFAULT 0,
  "prize_note" TEXT,
  "prize_handed_over" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fest_result_entries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "fest_result_entries_result_id_idx" ON "fest_result_entries"("result_id");

CREATE TABLE IF NOT EXISTS "points_ledger" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "source" "PointsSource" NOT NULL,
  "points" INTEGER NOT NULL,
  "result_id" UUID,
  "reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "points_ledger_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "points_ledger_event_id_user_id_source_key" ON "points_ledger"("event_id", "user_id", "source");
CREATE INDEX IF NOT EXISTS "points_ledger_user_id_idx" ON "points_ledger"("user_id");

CREATE TABLE IF NOT EXISTS "certificates" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "kind" "CertificateKind" NOT NULL,
  "placement_label" TEXT,
  "name_snapshot" TEXT NOT NULL,
  "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revoked_at" TIMESTAMPTZ(6),
  CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "certificates_event_id_user_id_kind_key" ON "certificates"("event_id", "user_id", "kind");
CREATE INDEX IF NOT EXISTS "certificates_user_id_idx" ON "certificates"("user_id");

CREATE TABLE IF NOT EXISTS "support_tickets" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "fest_id" UUID NOT NULL REFERENCES "fests"("id") ON DELETE CASCADE,
  "user_id" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "event_id" UUID REFERENCES "events"("id") ON DELETE SET NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT,
  "category" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
  "assigned_to" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "access_token" TEXT NOT NULL,
  "thread" JSONB NOT NULL DEFAULT '[]',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "support_tickets_access_token_key" ON "support_tickets"("access_token");
CREATE INDEX IF NOT EXISTS "support_tickets_fest_id_status_idx" ON "support_tickets"("fest_id", "status");

CREATE TABLE IF NOT EXISTS "jobs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "kind" TEXT NOT NULL,
  "payload" JSONB NOT NULL DEFAULT '{}',
  "run_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "locked_at" TIMESTAMPTZ(6),
  "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
  "last_error" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "jobs_status_run_at_idx" ON "jobs"("status", "run_at");

CREATE TABLE IF NOT EXISTS "app_configs" (
  "key" TEXT NOT NULL,
  "value" JSONB NOT NULL DEFAULT '{}',
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_configs_pkey" PRIMARY KEY ("key")
);

-- 6. RLS Helper Functions (SECURITY DEFINER, stable)
CREATE OR REPLACE FUNCTION public.is_src(p_fest_id UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM fest_members fm
      WHERE fm.fest_id = p_fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.fest_role = 'SRC'
        AND fm.active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.is_fest_member(p_fest_id UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM fest_members fm
      WHERE fm.fest_id = p_fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.is_dept_staff(p_event_id UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM events e
    JOIN fest_members fm ON fm.fest_id = e.fest_id
    WHERE e.id = p_event_id
      AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND fm.active = true
      AND (fm.fest_role = 'SRC' OR (fm.fest_role IN ('HEAD', 'SUBHEAD') AND fm.department_id = e.department_id))
  ) OR current_setting('app.global_role', true) = 'PLATFORM_ADMIN';
$$;

CREATE OR REPLACE FUNCTION public.can_checkin(p_event_id UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_src((SELECT fest_id FROM events WHERE id = p_event_id))
    OR EXISTS (
      SELECT 1 FROM event_staff es
      WHERE es.event_id = p_event_id
        AND es.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND es.can_checkin = true
        AND es.active = true
    );
$$;

-- 7. Enable Row-Level Security on All New Tables
ALTER TABLE "fests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "departments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fest_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "event_staff" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sponsors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "schedule_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "faq_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organisations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "participant_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "check_ins" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organiser_posts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "issue_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fest_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fest_result_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "points_ledger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "certificates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "support_tickets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "app_configs" ENABLE ROW LEVEL SECURITY;

-- Baseline RLS policies (fail-closed default; explicit read/write scopes)
CREATE POLICY "fests_read" ON "fests" FOR SELECT USING (status = 'PUBLISHED' OR public.is_fest_member(id));
CREATE POLICY "departments_read" ON "departments" FOR SELECT USING (true);
CREATE POLICY "sponsors_read" ON "sponsors" FOR SELECT USING (visible = true OR public.is_src(fest_id));
CREATE POLICY "schedule_read" ON "schedule_items" FOR SELECT USING (visible = true OR public.is_src(fest_id));
CREATE POLICY "faq_read" ON "faq_items" FOR SELECT USING (visible = true OR public.is_src(fest_id));
CREATE POLICY "organisations_read" ON "organisations" FOR SELECT USING (hidden = false OR current_setting('app.global_role', true) = 'PLATFORM_ADMIN');
CREATE POLICY "participant_profiles_owner" ON "participant_profiles" FOR ALL USING (
  user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  OR current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
);
CREATE POLICY "fest_members_read" ON "fest_members" FOR SELECT USING (
  user_id = NULLIF(current_setting('app.user_id', true), '')::uuid OR public.is_fest_member(fest_id)
);
CREATE POLICY "event_staff_read" ON "event_staff" FOR SELECT USING (
  user_id = NULLIF(current_setting('app.user_id', true), '')::uuid OR public.is_dept_staff(event_id)
);
CREATE POLICY "payments_read" ON "payments" FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM event_registrations r
    WHERE r.id = registration_id AND r.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  ) OR current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
);
CREATE POLICY "check_ins_read" ON "check_ins" FOR SELECT USING (
  user_id = NULLIF(current_setting('app.user_id', true), '')::uuid OR public.can_checkin(event_id) OR public.is_dept_staff(event_id)
);
CREATE POLICY "organiser_posts_read" ON "organiser_posts" FOR SELECT USING (public.is_fest_member(fest_id));
CREATE POLICY "issue_reports_read" ON "issue_reports" FOR SELECT USING (
  reporter_id = NULLIF(current_setting('app.user_id', true), '')::uuid OR public.is_dept_staff(event_id)
);
CREATE POLICY "fest_results_read" ON "fest_results" FOR SELECT USING (status = 'PUBLISHED' OR public.is_dept_staff(event_id));
CREATE POLICY "fest_result_entries_read" ON "fest_result_entries" FOR SELECT USING (
  EXISTS (SELECT 1 FROM fest_results fr WHERE fr.id = result_id AND (fr.status = 'PUBLISHED' OR public.is_dept_staff(fr.event_id)))
);
CREATE POLICY "points_ledger_read" ON "points_ledger" FOR SELECT USING (
  user_id = NULLIF(current_setting('app.user_id', true), '')::uuid OR current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
);
CREATE POLICY "certificates_read" ON "certificates" FOR SELECT USING (true);
CREATE POLICY "support_tickets_read" ON "support_tickets" FOR SELECT USING (
  user_id = NULLIF(current_setting('app.user_id', true), '')::uuid OR public.is_fest_member(fest_id)
);
CREATE POLICY "app_configs_read" ON "app_configs" FOR SELECT USING (true);

-- 8. Update upsert_oauth_user to classify non-institutional emails as PARTICIPANT
CREATE OR REPLACE FUNCTION public.upsert_oauth_user(p_google_sub text, p_email text, p_full_name text) RETURNS SETOF public.users
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_role "GlobalRole" := 'PARTICIPANT'::"GlobalRole";
  v_user users%ROWTYPE;
BEGIN
  IF lower(p_email) LIKE '%@adypu.edu.in' THEN
    v_role := 'STUDENT'::"GlobalRole";
  ELSIF lower(p_email) LIKE '%@newtonschool.co' THEN
    v_role := 'FACULTY_MENTOR'::"GlobalRole";
  END IF;

  SELECT * INTO v_user FROM users WHERE email = p_email AND deleted_at IS NULL;

  IF FOUND THEN
    IF v_user.google_sub IS DISTINCT FROM p_google_sub THEN
      IF v_user.google_sub LIKE 'provisioned:%'
         OR v_user.google_sub LIKE 'pending-oauth-%'
         OR v_user.google_sub LIKE 'unverified%'
         OR v_user.google_sub IS NULL THEN
        UPDATE users
        SET google_sub = p_google_sub, full_name = p_full_name, updated_at = NOW()
        WHERE id = v_user.id
        RETURNING * INTO v_user;
      ELSE
        RAISE EXCEPTION 'ACCOUNT_LINK_CONFLICT: Email is already linked to another Google identity'
          USING ERRCODE = 'U0001';
      END IF;
    ELSIF v_user.full_name IS DISTINCT FROM p_full_name THEN
      UPDATE users
      SET full_name = p_full_name, updated_at = NOW()
      WHERE id = v_user.id
      RETURNING * INTO v_user;
    END IF;
    RETURN NEXT v_user;
    RETURN;
  END IF;

  RETURN QUERY
  INSERT INTO users (id, google_sub, email, full_name, global_role)
  VALUES (gen_random_uuid(), p_google_sub, p_email, p_full_name, v_role)
  ON CONFLICT (google_sub) DO UPDATE
  SET
    email = EXCLUDED.email,
    full_name = EXCLUDED.full_name,
    updated_at = NOW()
  WHERE users.deleted_at IS NULL
  RETURNING *;
END;
$$;
