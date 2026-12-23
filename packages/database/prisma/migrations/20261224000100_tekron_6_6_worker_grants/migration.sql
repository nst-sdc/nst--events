-- Tekron 3.0 Prompt 6.6: Least-privilege table grants and RLS policies for nst_worker
-- so real payment.refund, waitlist.promote, and email.send handlers execute without superuser/BYPASSRLS.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_worker') THEN
    GRANT SELECT ON TABLE "users" TO "nst_worker";
    GRANT SELECT ON TABLE "events" TO "nst_worker";
    GRANT SELECT, UPDATE ON TABLE "event_registrations" TO "nst_worker";
    GRANT SELECT, UPDATE ON TABLE "payments" TO "nst_worker";
    GRANT SELECT, INSERT, UPDATE ON TABLE "email_deliveries" TO "nst_worker";
    GRANT INSERT ON TABLE "audit_logs" TO "nst_worker";

    -- Worker-only policies (never granted to nst_app or public).
    DROP POLICY IF EXISTS "worker_events_select" ON "events";
    CREATE POLICY "worker_events_select" ON "events"
      FOR SELECT TO "nst_worker" USING (true);

    DROP POLICY IF EXISTS "worker_event_registrations_update" ON "event_registrations";
    CREATE POLICY "worker_event_registrations_update" ON "event_registrations"
      FOR UPDATE TO "nst_worker" USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "worker_payments_select" ON "payments";
    CREATE POLICY "worker_payments_select" ON "payments"
      FOR SELECT TO "nst_worker" USING (true);

    DROP POLICY IF EXISTS "worker_payments_update" ON "payments";
    CREATE POLICY "worker_payments_update" ON "payments"
      FOR UPDATE TO "nst_worker" USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "worker_email_deliveries_all" ON "email_deliveries";
    CREATE POLICY "worker_email_deliveries_all" ON "email_deliveries"
      FOR SELECT TO "nst_worker" USING (true);
    DROP POLICY IF EXISTS "worker_email_deliveries_insert" ON "email_deliveries";
    CREATE POLICY "worker_email_deliveries_insert" ON "email_deliveries"
      FOR INSERT TO "nst_worker" WITH CHECK (true);
    DROP POLICY IF EXISTS "worker_email_deliveries_update" ON "email_deliveries";
    CREATE POLICY "worker_email_deliveries_update" ON "email_deliveries"
      FOR UPDATE TO "nst_worker" USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "worker_audit_logs_insert" ON "audit_logs";
    CREATE POLICY "worker_audit_logs_insert" ON "audit_logs"
      FOR INSERT TO "nst_worker" WITH CHECK (true);
  END IF;
END
$$;
