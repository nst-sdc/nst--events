-- Tekron 3.0 Milestone 13: Shared Shift Scheduling & Staff Attendance
-- Completely separate from participant event check-ins (check_ins / event_registrations).
-- Least-privilege RLS with append-only shift/attendance audit history.

CREATE TABLE IF NOT EXISTS "staff_shifts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "fest_id" UUID NOT NULL REFERENCES "fests"("id") ON DELETE CASCADE,
  "department_id" UUID NOT NULL REFERENCES "departments"("id") ON DELETE RESTRICT,
  "event_id" UUID REFERENCES "events"("id") ON DELETE SET NULL,
  "assigned_to" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "created_by" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "title" TEXT NOT NULL CHECK (char_length(trim("title")) BETWEEN 3 AND 160),
  "description" TEXT NOT NULL DEFAULT '',
  "venue" TEXT,
  "instructions" TEXT NOT NULL DEFAULT '',
  "starts_at" TIMESTAMPTZ(6) NOT NULL,
  "ends_at" TIMESTAMPTZ(6) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK ("status" IN ('SCHEDULED', 'CANCELLED', 'COMPLETED')),
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_shifts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "staff_shifts_time_order_chk" CHECK ("ends_at" > "starts_at")
);

CREATE TABLE IF NOT EXISTS "staff_shift_attendance" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "shift_id" UUID NOT NULL REFERENCES "staff_shifts"("id") ON DELETE CASCADE,
  "fest_id" UUID NOT NULL REFERENCES "fests"("id") ON DELETE CASCADE,
  "staff_user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "expected_start" TIMESTAMPTZ(6) NOT NULL,
  "expected_end" TIMESTAMPTZ(6) NOT NULL,
  "check_in_at" TIMESTAMPTZ(6),
  "check_out_at" TIMESTAMPTZ(6),
  "status" TEXT NOT NULL CHECK ("status" IN ('PRESENT', 'LATE', 'ABSENT', 'EXCUSED')),
  "recorded_by" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "notes" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_shift_attendance_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "staff_shift_attendance_unique_shift_staff" UNIQUE ("shift_id", "staff_user_id"),
  CONSTRAINT "staff_shift_attendance_checkout_chk" CHECK ("check_out_at" IS NULL OR "check_in_at" IS NULL OR "check_out_at" >= "check_in_at")
);

CREATE TABLE IF NOT EXISTS "staff_shift_audit" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "shift_id" UUID NOT NULL REFERENCES "staff_shifts"("id") ON DELETE CASCADE,
  "attendance_id" UUID REFERENCES "staff_shift_attendance"("id") ON DELETE SET NULL,
  "actor_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "actor_role" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "previous_value" JSONB,
  "new_value" JSONB,
  "note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_shift_audit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "staff_shifts_fest_assigned_time_idx" ON "staff_shifts"("fest_id", "assigned_to", "starts_at");
CREATE INDEX IF NOT EXISTS "staff_shifts_fest_dept_time_idx" ON "staff_shifts"("fest_id", "department_id", "starts_at");
CREATE INDEX IF NOT EXISTS "staff_shifts_event_idx" ON "staff_shifts"("event_id");
CREATE INDEX IF NOT EXISTS "staff_shifts_active_overlap_idx" ON "staff_shifts"("fest_id", "assigned_to", "starts_at", "ends_at") WHERE "status" = 'SCHEDULED';
CREATE INDEX IF NOT EXISTS "staff_shift_attendance_fest_staff_idx" ON "staff_shift_attendance"("fest_id", "staff_user_id");
CREATE INDEX IF NOT EXISTS "staff_shift_audit_shift_created_idx" ON "staff_shift_audit"("shift_id", "created_at" DESC);

ALTER TABLE "staff_shifts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "staff_shift_attendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "staff_shift_audit" ENABLE ROW LEVEL SECURITY;

-- Helper: caller can manage shifts/attendance in this fest + department.
CREATE OR REPLACE FUNCTION public.can_manage_staff_shift(
  p_fest_id uuid,
  p_dept_id uuid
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
          OR (fm.fest_role = 'SUBHEAD' AND fm.can_manage_volunteers = true AND fm.department_id = p_dept_id)
        )
    )
  );
$$;

-- Helper: caller can view a shift row (assigned staff, creator, or department/fest manager).
CREATE OR REPLACE FUNCTION public.can_view_staff_shift(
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
    OR public.can_manage_staff_shift(p_fest_id, p_dept_id)
  );
$$;

REVOKE ALL ON FUNCTION public.can_manage_staff_shift(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_view_staff_shift(uuid, uuid, uuid, uuid) FROM PUBLIC;

-- staff_shifts RLS policies
DROP POLICY IF EXISTS "staff_shifts_select" ON "staff_shifts";
CREATE POLICY "staff_shifts_select" ON "staff_shifts"
  FOR SELECT USING (public.can_view_staff_shift(fest_id, department_id, assigned_to, created_by));

DROP POLICY IF EXISTS "staff_shifts_insert" ON "staff_shifts";
CREATE POLICY "staff_shifts_insert" ON "staff_shifts"
  FOR INSERT WITH CHECK (
    created_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND public.can_manage_staff_shift(fest_id, department_id)
  );

DROP POLICY IF EXISTS "staff_shifts_update" ON "staff_shifts";
CREATE POLICY "staff_shifts_update" ON "staff_shifts"
  FOR UPDATE USING (public.can_manage_staff_shift(fest_id, department_id))
  WITH CHECK (public.can_manage_staff_shift(fest_id, department_id));

-- staff_shift_attendance RLS policies
DROP POLICY IF EXISTS "staff_shift_attendance_select" ON "staff_shift_attendance";
CREATE POLICY "staff_shift_attendance_select" ON "staff_shift_attendance"
  FOR SELECT USING (
    staff_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR EXISTS (
      SELECT 1 FROM public.staff_shifts s
      WHERE s.id = staff_shift_attendance.shift_id
        AND public.can_manage_staff_shift(s.fest_id, s.department_id)
    )
  );

DROP POLICY IF EXISTS "staff_shift_attendance_insert" ON "staff_shift_attendance";
CREATE POLICY "staff_shift_attendance_insert" ON "staff_shift_attendance"
  FOR INSERT WITH CHECK (
    recorded_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND EXISTS (
      SELECT 1 FROM public.staff_shifts s
      WHERE s.id = staff_shift_attendance.shift_id
        AND public.can_manage_staff_shift(s.fest_id, s.department_id)
    )
  );

DROP POLICY IF EXISTS "staff_shift_attendance_update" ON "staff_shift_attendance";
CREATE POLICY "staff_shift_attendance_update" ON "staff_shift_attendance"
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.staff_shifts s
      WHERE s.id = staff_shift_attendance.shift_id
        AND public.can_manage_staff_shift(s.fest_id, s.department_id)
    )
  )
  WITH CHECK (
    recorded_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND EXISTS (
      SELECT 1 FROM public.staff_shifts s
      WHERE s.id = staff_shift_attendance.shift_id
        AND public.can_manage_staff_shift(s.fest_id, s.department_id)
    )
  );

-- staff_shift_audit RLS policies (append-only)
DROP POLICY IF EXISTS "staff_shift_audit_select" ON "staff_shift_audit";
CREATE POLICY "staff_shift_audit_select" ON "staff_shift_audit"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.staff_shifts s
      WHERE s.id = staff_shift_audit.shift_id
        AND public.can_view_staff_shift(s.fest_id, s.department_id, s.assigned_to, s.created_by)
    )
  );

DROP POLICY IF EXISTS "staff_shift_audit_insert" ON "staff_shift_audit";
CREATE POLICY "staff_shift_audit_insert" ON "staff_shift_audit"
  FOR INSERT WITH CHECK (
    actor_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND EXISTS (
      SELECT 1 FROM public.staff_shifts s
      WHERE s.id = staff_shift_audit.shift_id
        AND public.can_view_staff_shift(s.fest_id, s.department_id, s.assigned_to, s.created_by)
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_app') THEN
    GRANT EXECUTE ON FUNCTION public.can_manage_staff_shift(uuid, uuid) TO "nst_app";
    GRANT EXECUTE ON FUNCTION public.can_view_staff_shift(uuid, uuid, uuid, uuid) TO "nst_app";
    GRANT SELECT, INSERT, UPDATE ON TABLE "staff_shifts" TO "nst_app";
    GRANT SELECT, INSERT, UPDATE ON TABLE "staff_shift_attendance" TO "nst_app";
    GRANT SELECT, INSERT ON TABLE "staff_shift_audit" TO "nst_app";
    REVOKE DELETE ON TABLE "staff_shifts" FROM "nst_app";
    REVOKE DELETE ON TABLE "staff_shift_attendance" FROM "nst_app";
    REVOKE UPDATE, DELETE ON TABLE "staff_shift_audit" FROM "nst_app";
  END IF;
END
$$;
