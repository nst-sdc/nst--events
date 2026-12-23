-- Tekron 3.0 Milestone 14: Shared Operational Incident Management
-- Strictly separate from participant support_tickets.
-- Least-privilege RLS with append-only incident activity history.

CREATE TABLE IF NOT EXISTS "staff_incidents" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "fest_id" UUID NOT NULL REFERENCES "fests"("id") ON DELETE CASCADE,
  "department_id" UUID NOT NULL REFERENCES "departments"("id") ON DELETE RESTRICT,
  "event_id" UUID REFERENCES "events"("id") ON DELETE SET NULL,
  "reported_by" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "assigned_to" UUID REFERENCES "users"("id") ON DELETE RESTRICT,
  "title" TEXT NOT NULL CHECK (char_length(trim("title")) BETWEEN 3 AND 160),
  "description" TEXT NOT NULL DEFAULT '',
  "category" TEXT NOT NULL CHECK ("category" IN ('SAFETY', 'VENUE', 'EQUIPMENT', 'STAFFING', 'CROWD', 'SCHEDULE', 'TECHNICAL', 'OTHER')),
  "severity" TEXT NOT NULL CHECK ("severity" IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  "status" TEXT NOT NULL DEFAULT 'OPEN' CHECK ("status" IN ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED')),
  "location" TEXT,
  "resolution_notes" TEXT,
  "resolved_at" TIMESTAMPTZ(6),
  "escalated_to_role" TEXT,
  "escalated_at" TIMESTAMPTZ(6),
  "critical_notified_at" TIMESTAMPTZ(6),
  "critical_notification_key" TEXT UNIQUE,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_incidents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "staff_incident_activity" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "incident_id" UUID NOT NULL REFERENCES "staff_incidents"("id") ON DELETE CASCADE,
  "actor_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "actor_role" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "previous_value" JSONB,
  "new_value" JSONB,
  "note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_incident_activity_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "staff_incidents_fest_status_sev_idx" ON "staff_incidents"("fest_id", "status", "severity", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "staff_incidents_fest_dept_idx" ON "staff_incidents"("fest_id", "department_id", "status");
CREATE INDEX IF NOT EXISTS "staff_incidents_event_idx" ON "staff_incidents"("event_id");
CREATE INDEX IF NOT EXISTS "staff_incidents_reporter_idx" ON "staff_incidents"("fest_id", "reported_by");
CREATE INDEX IF NOT EXISTS "staff_incident_activity_incident_idx" ON "staff_incident_activity"("incident_id", "created_at" DESC);

ALTER TABLE "staff_incidents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "staff_incident_activity" ENABLE ROW LEVEL SECURITY;

-- Manager scope: SRC fest-wide, HEAD own dept, SUBHEAD own dept or active assigned event.
CREATE OR REPLACE FUNCTION public.can_manage_staff_incident(
  p_fest_id uuid,
  p_dept_id uuid,
  p_event_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT (
    public.is_src(p_fest_id)
    OR EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = p_fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          (fm.fest_role = 'HEAD' AND fm.department_id = p_dept_id)
          OR (fm.fest_role = 'SUBHEAD' AND fm.department_id = p_dept_id)
        )
    )
    OR (
      p_event_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.fest_members fm
        JOIN public.event_staff es ON es.user_id = fm.user_id AND es.event_id = p_event_id AND es.active = true
        WHERE fm.fest_id = p_fest_id
          AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND fm.active = true
          AND fm.fest_role = 'SUBHEAD'
      )
    )
  );
$$;

-- Reporter scope: managers OR active VOLUNTEER assigned to the event.
CREATE OR REPLACE FUNCTION public.can_report_staff_incident(
  p_fest_id uuid,
  p_dept_id uuid,
  p_event_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT (
    public.can_manage_staff_incident(p_fest_id, p_dept_id, p_event_id)
    OR (
      p_event_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.fest_members fm
        JOIN public.event_staff es ON es.user_id = fm.user_id AND es.event_id = p_event_id AND es.active = true
        WHERE fm.fest_id = p_fest_id
          AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND fm.active = true
          AND fm.fest_role = 'VOLUNTEER'
      )
    )
  );
$$;

-- View scope: reporter, assigned owner, or manager in scope.
CREATE OR REPLACE FUNCTION public.can_view_staff_incident(
  p_fest_id uuid,
  p_dept_id uuid,
  p_event_id uuid,
  p_reported_by uuid,
  p_assigned_to uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT (
    p_reported_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR p_assigned_to = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR public.can_manage_staff_incident(p_fest_id, p_dept_id, p_event_id)
  );
$$;

-- Helper: list active SRC user IDs for a fest (used for CRITICAL incident alert fan-out).
CREATE OR REPLACE FUNCTION public.tekron_fest_src_user_ids(p_fest_id uuid)
RETURNS TABLE(user_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT DISTINCT fm.user_id
  FROM public.fest_members fm
  WHERE fm.fest_id = p_fest_id
    AND fm.active = true
    AND fm.user_id IS NOT NULL
    AND fm.fest_role IN ('SRC_2YR', 'SRC_1YR', 'SRC');
$$;

REVOKE ALL ON FUNCTION public.can_manage_staff_incident(uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_report_staff_incident(uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_view_staff_incident(uuid, uuid, uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tekron_fest_src_user_ids(uuid) FROM PUBLIC;

-- staff_incidents RLS
DROP POLICY IF EXISTS "staff_incidents_select" ON "staff_incidents";
CREATE POLICY "staff_incidents_select" ON "staff_incidents"
  FOR SELECT USING (public.can_view_staff_incident(fest_id, department_id, event_id, reported_by, assigned_to));

DROP POLICY IF EXISTS "staff_incidents_insert" ON "staff_incidents";
CREATE POLICY "staff_incidents_insert" ON "staff_incidents"
  FOR INSERT WITH CHECK (
    reported_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND public.can_report_staff_incident(fest_id, department_id, event_id)
  );

DROP POLICY IF EXISTS "staff_incidents_update" ON "staff_incidents";
CREATE POLICY "staff_incidents_update" ON "staff_incidents"
  FOR UPDATE USING (public.can_manage_staff_incident(fest_id, department_id, event_id))
  WITH CHECK (public.can_manage_staff_incident(fest_id, department_id, event_id));

-- staff_incident_activity RLS (append-only)
DROP POLICY IF EXISTS "staff_incident_activity_select" ON "staff_incident_activity";
CREATE POLICY "staff_incident_activity_select" ON "staff_incident_activity"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.staff_incidents i
      WHERE i.id = staff_incident_activity.incident_id
        AND public.can_view_staff_incident(i.fest_id, i.department_id, i.event_id, i.reported_by, i.assigned_to)
    )
  );

DROP POLICY IF EXISTS "staff_incident_activity_insert" ON "staff_incident_activity";
CREATE POLICY "staff_incident_activity_insert" ON "staff_incident_activity"
  FOR INSERT WITH CHECK (
    actor_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND EXISTS (
      SELECT 1 FROM public.staff_incidents i
      WHERE i.id = staff_incident_activity.incident_id
        AND public.can_view_staff_incident(i.fest_id, i.department_id, i.event_id, i.reported_by, i.assigned_to)
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_app') THEN
    GRANT EXECUTE ON FUNCTION public.can_manage_staff_incident(uuid, uuid, uuid) TO "nst_app";
    GRANT EXECUTE ON FUNCTION public.can_report_staff_incident(uuid, uuid, uuid) TO "nst_app";
    GRANT EXECUTE ON FUNCTION public.can_view_staff_incident(uuid, uuid, uuid, uuid, uuid) TO "nst_app";
    GRANT EXECUTE ON FUNCTION public.tekron_fest_src_user_ids(uuid) TO "nst_app";
    GRANT SELECT, INSERT, UPDATE ON TABLE "staff_incidents" TO "nst_app";
    GRANT SELECT, INSERT ON TABLE "staff_incident_activity" TO "nst_app";
    REVOKE DELETE ON TABLE "staff_incidents" FROM "nst_app";
    REVOKE UPDATE, DELETE ON TABLE "staff_incident_activity" FROM "nst_app";
  END IF;
END
$$;
