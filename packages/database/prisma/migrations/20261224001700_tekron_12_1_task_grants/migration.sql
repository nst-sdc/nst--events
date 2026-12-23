-- Tekron 3.0 Milestone 12.1: Tighten least-privilege grants on task tables.
-- Default privileges grant arwd to nst_app on new tables; explicitly revoke
-- mutating privileges so staff_task_activity is strictly append-only and
-- staff_tasks cannot be hard-deleted by nst_app.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_app') THEN
    REVOKE UPDATE, DELETE ON TABLE "staff_task_activity" FROM "nst_app";
    REVOKE DELETE ON TABLE "staff_tasks" FROM "nst_app";
  END IF;
END
$$;
