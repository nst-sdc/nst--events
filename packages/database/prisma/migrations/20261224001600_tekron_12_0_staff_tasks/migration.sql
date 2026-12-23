-- Tekron 3.0 Milestone 12: Shared Task Management System
-- Reuses existing fests, departments, events, and users tables.
-- Strict RLS and append-only task activity history.

CREATE TABLE IF NOT EXISTS "staff_tasks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "fest_id" UUID NOT NULL REFERENCES "fests"("id") ON DELETE CASCADE,
  "title" TEXT NOT NULL CHECK (char_length(trim("title")) BETWEEN 3 AND 160),
  "description" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'OPEN' CHECK ("status" IN ('OPEN', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED', 'CANCELLED')),
  "priority" TEXT NOT NULL DEFAULT 'NORMAL' CHECK ("priority" IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  "created_by" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "assigned_to" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "department_id" UUID REFERENCES "departments"("id") ON DELETE SET NULL,
  "event_id" UUID REFERENCES "events"("id") ON DELETE SET NULL,
  "location" TEXT,
  "due_at" TIMESTAMPTZ(6),
  "completed_at" TIMESTAMPTZ(6),
  "completion_note" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_tasks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "staff_task_activity" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "task_id" UUID NOT NULL REFERENCES "staff_tasks"("id") ON DELETE CASCADE,
  "actor_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "actor_role" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "previous_value" JSONB,
  "new_value" JSONB,
  "note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_task_activity_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "staff_tasks_fest_assigned_status_idx" ON "staff_tasks"("fest_id", "assigned_to", "status");
CREATE INDEX IF NOT EXISTS "staff_tasks_fest_dept_status_idx" ON "staff_tasks"("fest_id", "department_id", "status");
CREATE INDEX IF NOT EXISTS "staff_tasks_event_idx" ON "staff_tasks"("event_id");
CREATE INDEX IF NOT EXISTS "staff_tasks_due_at_idx" ON "staff_tasks"("due_at") WHERE "status" NOT IN ('COMPLETED', 'CANCELLED');
CREATE INDEX IF NOT EXISTS "staff_task_activity_task_created_idx" ON "staff_task_activity"("task_id", "created_at" DESC);

ALTER TABLE "staff_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "staff_task_activity" ENABLE ROW LEVEL SECURITY;

-- Helper: caller can see a task row per Milestone 12 visibility rules.
CREATE OR REPLACE FUNCTION public.can_view_staff_task(
  p_fest_id uuid,
  p_dept_id uuid,
  p_assigned_to uuid,
  p_created_by uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT (
    p_assigned_to = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR p_created_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR public.is_src(p_fest_id)
    OR EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = p_fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          (fm.fest_role = 'HEAD' AND fm.department_id = p_dept_id)
          OR (fm.fest_role = 'SUBHEAD' AND fm.can_manage_volunteers = true AND fm.department_id = p_dept_id)
        )
    )
  );
$$;

REVOKE ALL ON FUNCTION public.can_view_staff_task(uuid, uuid, uuid, uuid) FROM PUBLIC;

DROP POLICY IF EXISTS "staff_tasks_select" ON "staff_tasks";
CREATE POLICY "staff_tasks_select" ON "staff_tasks"
  FOR SELECT USING (public.can_view_staff_task(fest_id, department_id, assigned_to, created_by));

DROP POLICY IF EXISTS "staff_tasks_insert" ON "staff_tasks";
CREATE POLICY "staff_tasks_insert" ON "staff_tasks"
  FOR INSERT WITH CHECK (
    created_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND (
      public.is_src(fest_id)
      OR EXISTS (
        SELECT 1 FROM public.fest_members fm
        WHERE fm.fest_id = staff_tasks.fest_id
          AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND fm.active = true
          AND (
            (fm.fest_role = 'HEAD' AND fm.department_id = staff_tasks.department_id)
            OR (fm.fest_role = 'SUBHEAD' AND fm.can_manage_volunteers = true AND fm.department_id = staff_tasks.department_id)
          )
      )
    )
  );

DROP POLICY IF EXISTS "staff_tasks_update" ON "staff_tasks";
CREATE POLICY "staff_tasks_update" ON "staff_tasks"
  FOR UPDATE USING (public.can_view_staff_task(fest_id, department_id, assigned_to, created_by))
  WITH CHECK (public.can_view_staff_task(fest_id, department_id, assigned_to, created_by));

DROP POLICY IF EXISTS "staff_task_activity_select" ON "staff_task_activity";
CREATE POLICY "staff_task_activity_select" ON "staff_task_activity"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.staff_tasks t
      WHERE t.id = staff_task_activity.task_id
        AND public.can_view_staff_task(t.fest_id, t.department_id, t.assigned_to, t.created_by)
    )
  );

DROP POLICY IF EXISTS "staff_task_activity_insert" ON "staff_task_activity";
CREATE POLICY "staff_task_activity_insert" ON "staff_task_activity"
  FOR INSERT WITH CHECK (
    actor_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND EXISTS (
      SELECT 1 FROM public.staff_tasks t
      WHERE t.id = staff_task_activity.task_id
        AND public.can_view_staff_task(t.fest_id, t.department_id, t.assigned_to, t.created_by)
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_app') THEN
    GRANT EXECUTE ON FUNCTION public.can_view_staff_task(uuid, uuid, uuid, uuid) TO "nst_app";
    GRANT SELECT, INSERT, UPDATE ON TABLE "staff_tasks" TO "nst_app";
    GRANT SELECT, INSERT ON TABLE "staff_task_activity" TO "nst_app";
  END IF;
END
$$;
