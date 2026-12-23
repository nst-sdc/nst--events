-- Forward migration: support lock-free SMTP claiming and bounded retries in cmd/worker.
-- Leaves historical migration 20261222000000_tekron_fest_hub untouched.
BEGIN;

ALTER TABLE public.tekron_email_logs
  DROP CONSTRAINT IF EXISTS tekron_email_logs_status_check;

ALTER TABLE public.tekron_email_logs
  ADD CONSTRAINT tekron_email_logs_status_check
  CHECK (status IN ('queued', 'sending', 'sent', 'failed'));

ALTER TABLE public.tekron_email_logs
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;

GRANT SELECT, UPDATE (status, attempts, sent_at, error_message, body_text)
  ON public.tekron_email_logs TO nst_worker;

COMMIT;

