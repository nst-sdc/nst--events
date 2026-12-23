-- Tekron 3.0 Prompt 6.6: Column-level UPDATE (registration_count) grant for nst_worker
-- so waitlist.promote updates seat count without granting write access to event metadata.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_worker') THEN
    GRANT UPDATE (registration_count) ON TABLE "events" TO "nst_worker";
    DROP POLICY IF EXISTS "worker_events_update" ON "events";
    CREATE POLICY "worker_events_update" ON "events"
      FOR UPDATE TO "nst_worker" USING (fest_id IS NOT NULL) WITH CHECK (fest_id IS NOT NULL);
  END IF;
END
$$;
