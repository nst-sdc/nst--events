-- Tekron 4.0 Payments, Refunds & Transactional Email Deliveries (Additive, Forward-Only, RLS-Enforced)

ALTER TABLE "payments"
  ADD COLUMN IF NOT EXISTS "gateway_refund_id" TEXT,
  ADD COLUMN IF NOT EXISTS "refund_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "refund_error" TEXT;

CREATE TABLE IF NOT EXISTS "email_deliveries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "idempotency_key" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "recipient_email" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "event_id" UUID REFERENCES "events"("id") ON DELETE SET NULL,
  "registration_id" UUID REFERENCES "event_registrations"("id") ON DELETE SET NULL,
  "payment_id" UUID REFERENCES "payments"("id") ON DELETE SET NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "provider_message_id" TEXT,
  "last_error" TEXT,
  "sent_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "email_deliveries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "email_deliveries_idempotency_key_key" ON "email_deliveries"("idempotency_key");
CREATE INDEX IF NOT EXISTS "email_deliveries_status_created_at_idx" ON "email_deliveries"("status", "created_at");

ALTER TABLE "email_deliveries" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "email_deliveries_read" ON "email_deliveries";
CREATE POLICY "email_deliveries_read" ON "email_deliveries" FOR SELECT USING (
  current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
);
