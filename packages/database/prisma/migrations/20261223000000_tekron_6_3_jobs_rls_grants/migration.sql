-- Tekron 3.0 Prompt 6.3: Least-privilege RLS policies and grants for jobs queue.
-- nst_app may enqueue (INSERT only); nst_worker may claim/update (SELECT, UPDATE only).
-- Neither role receives BYPASSRLS, superuser, or DELETE privileges.

REVOKE SELECT, UPDATE, DELETE ON TABLE "jobs" FROM "nst_app";
GRANT INSERT ON TABLE "jobs" TO "nst_app";
GRANT SELECT, UPDATE ON TABLE "jobs" TO "nst_worker";

DROP POLICY IF EXISTS "jobs_app_insert" ON "jobs";
CREATE POLICY "jobs_app_insert" ON "jobs"
  FOR INSERT TO "nst_app"
  WITH CHECK (true);

DROP POLICY IF EXISTS "jobs_worker_select" ON "jobs";
CREATE POLICY "jobs_worker_select" ON "jobs"
  FOR SELECT TO "nst_worker"
  USING (true);

DROP POLICY IF EXISTS "jobs_worker_update" ON "jobs";
CREATE POLICY "jobs_worker_update" ON "jobs"
  FOR UPDATE TO "nst_worker"
  USING (true)
  WITH CHECK (true);
