-- Batch 3: Database integrity and security hardening.
-- Preserves all Feature 19 column-level payment/registration grants and RLS.

-- 1. CHECK constraints (NOT VALID on events where 4 legacy rows pre-exist).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_capacity_nonneg_chk') THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_capacity_nonneg_chk
      CHECK (
        (max_capacity IS NULL OR max_capacity >= 0)
        AND (max_participants IS NULL OR max_participants >= 0)
        AND price_paise >= 0
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_team_bounds_chk') THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_team_bounds_chk
      CHECK (
        (team_min IS NULL OR team_min >= 1)
        AND (team_max IS NULL OR team_max >= 1)
        AND (team_min IS NULL OR team_max IS NULL OR team_min <= team_max)
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_time_range_chk') THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_time_range_chk
      CHECK (end_time > start_time) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payments_amount_paise_positive_chk') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT payments_amount_paise_positive_chk
      CHECK (amount_paise > 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_registrations_price_nonneg_chk') THEN
    ALTER TABLE public.event_registrations
      ADD CONSTRAINT event_registrations_price_nonneg_chk
      CHECK (price_quoted_paise >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_registrations_waitlist_pos_chk') THEN
    ALTER TABLE public.event_registrations
      ADD CONSTRAINT event_registrations_waitlist_pos_chk
      CHECK (waitlist_position IS NULL OR waitlist_position >= 1);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'schedule_items_time_range_chk') THEN
    ALTER TABLE public.schedule_items
      ADD CONSTRAINT schedule_items_time_range_chk
      CHECK (ends_at > starts_at);
  END IF;
END $$;

-- 2. Partial unique index on non-null payments.gateway_payment_id.
CREATE UNIQUE INDEX IF NOT EXISTS payments_gateway_payment_id_key
  ON public.payments (gateway_payment_id)
  WHERE gateway_payment_id IS NOT NULL;

-- 3. Foreign key for points_ledger.result_id -> fest_results(id) (0 orphan rows verified).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'points_ledger_result_id_fkey') THEN
    ALTER TABLE public.points_ledger
      ADD CONSTRAINT points_ledger_result_id_fkey
      FOREIGN KEY (result_id) REFERENCES public.fest_results(id)
      ON DELETE SET NULL;
  END IF;
END $$;

-- 4. Harden search_path on SECURITY DEFINER functions.
ALTER FUNCTION public.can_checkin(uuid) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.is_dept_staff(uuid) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.is_fest_member(uuid) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.upsert_oauth_user(text, text, text) SET search_path = pg_catalog, public, pg_temp;

-- 5. Tighten unrestricted jobs_app_insert policy to allowed job kinds & PENDING status.
DROP POLICY IF EXISTS jobs_app_insert ON public.jobs;
CREATE POLICY jobs_app_insert ON public.jobs
  FOR INSERT TO nst_app
  WITH CHECK (
    status = 'PENDING'::public."JobStatus"
    AND kind IN ('email.send', 'payment.refund', 'waitlist.promote')
  );

