-- Tekron 3.0 Prompt 6.6: Allow nst_worker to enqueue follow-up jobs (e.g. email.send
-- after waitlist.promote / payment.refund / hold expiry). DELETE remains denied.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_worker') THEN
    GRANT INSERT ON TABLE "jobs" TO "nst_worker";
    DROP POLICY IF EXISTS "jobs_worker_insert" ON "jobs";
    CREATE POLICY "jobs_worker_insert" ON "jobs"
      FOR INSERT TO "nst_worker" WITH CHECK (true);
  END IF;
END
$$;
