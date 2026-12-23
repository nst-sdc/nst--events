-- Tekron 3.0 Prompt 6.6: Allow nst_worker read-only SELECT on teams for email rendering.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_worker') THEN
    GRANT SELECT ON TABLE "teams" TO "nst_worker";
    DROP POLICY IF EXISTS "worker_teams_select" ON "teams";
    CREATE POLICY "worker_teams_select" ON "teams"
      FOR SELECT TO "nst_worker" USING (true);
  END IF;
END
$$;
