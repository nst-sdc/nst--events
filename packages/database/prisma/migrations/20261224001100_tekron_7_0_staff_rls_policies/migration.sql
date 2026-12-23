-- Tekron 3.0 Milestone 7: RLS policies & timing helper for the 5-role staff hierarchy.
-- Never weakens participant/public RLS. Application-level festauthz enforces exact
-- capability, seniority, and department scoping on every request.

CREATE OR REPLACE FUNCTION public.is_src(p_fest_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.fest_members fm
    WHERE fm.fest_id = p_fest_id
      AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND fm.active = true
      AND fm.fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_cms_manager(p_fest_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.fest_members fm
    WHERE fm.fest_id = p_fest_id
      AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND fm.active = true
      AND fm.fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR', 'HEAD')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_fest_staff_global_reader(p_fest_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.fest_members fm
    WHERE (p_fest_id IS NULL OR fm.fest_id = p_fest_id)
      AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND fm.active = true
      AND fm.fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR', 'HEAD', 'SUBHEAD')
  );
$$;

-- Narrow timing-only update helper: NEVER modifies title, description, fee, capacity, or state.
CREATE OR REPLACE FUNCTION public.tekron_update_event_timings(
  p_event_id uuid,
  p_start_time timestamptz,
  p_end_time timestamptz,
  p_reg_start timestamptz,
  p_reg_end timestamptz
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  UPDATE public.events
  SET start_time = p_start_time,
      end_time = p_end_time,
      registration_start_time = p_reg_start,
      registration_end_time = p_reg_end,
      updated_at = NOW()
  WHERE id = p_event_id
    AND fest_id IS NOT NULL
    AND deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = public.events.fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          fm.fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR')
          OR (fm.fest_role = 'HEAD' AND fm.department_id = public.events.department_id)
        )
    );
$$;

REVOKE ALL ON FUNCTION public.tekron_update_event_timings(uuid, timestamptz, timestamptz, timestamptz, timestamptz) FROM PUBLIC;

-- fest_members write policies for staff appointment (hierarchy enforced in Go festauthz.CanAppointRole).
DROP POLICY IF EXISTS "fest_members_staff_insert" ON "fest_members";
CREATE POLICY "fest_members_staff_insert" ON "fest_members"
  FOR INSERT WITH CHECK (
    public.is_src(fest_id)
    OR EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = fest_members.fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          (fm.fest_role = 'HEAD' AND fm.department_id = fest_members.department_id)
          OR (fm.fest_role = 'SUBHEAD' AND fm.can_manage_volunteers = true AND fm.department_id = fest_members.department_id)
        )
    )
  );

DROP POLICY IF EXISTS "fest_members_staff_update" ON "fest_members";
CREATE POLICY "fest_members_staff_update" ON "fest_members"
  FOR UPDATE USING (
    public.is_src(fest_id)
    OR EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = fest_members.fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          (fm.fest_role = 'HEAD' AND fm.department_id = fest_members.department_id)
          OR (fm.fest_role = 'SUBHEAD' AND fm.can_manage_volunteers = true AND fm.department_id = fest_members.department_id)
        )
    )
  );

-- CMS policies: SRC_2YR, SRC_1YR, SRC, HEAD.
DROP POLICY IF EXISTS "sponsors_read" ON "sponsors";
CREATE POLICY "sponsors_read" ON "sponsors" FOR SELECT USING (visible = true OR public.is_cms_manager(fest_id));
DROP POLICY IF EXISTS "sponsors_cms_write" ON "sponsors";
CREATE POLICY "sponsors_cms_write" ON "sponsors" FOR ALL USING (public.is_cms_manager(fest_id)) WITH CHECK (public.is_cms_manager(fest_id));

DROP POLICY IF EXISTS "schedule_read" ON "schedule_items";
CREATE POLICY "schedule_read" ON "schedule_items" FOR SELECT USING (visible = true OR public.is_cms_manager(fest_id));
DROP POLICY IF EXISTS "schedule_cms_write" ON "schedule_items";
CREATE POLICY "schedule_cms_write" ON "schedule_items" FOR ALL USING (public.is_cms_manager(fest_id)) WITH CHECK (public.is_cms_manager(fest_id));

DROP POLICY IF EXISTS "faq_read" ON "faq_items";
CREATE POLICY "faq_read" ON "faq_items" FOR SELECT USING (visible = true OR public.is_cms_manager(fest_id));
DROP POLICY IF EXISTS "faq_cms_write" ON "faq_items";
CREATE POLICY "faq_cms_write" ON "faq_items" FOR ALL USING (public.is_cms_manager(fest_id)) WITH CHECK (public.is_cms_manager(fest_id));

-- Global support ticket management for SRC_2YR, SRC_1YR, SRC, HEAD, SUBHEAD.
DROP POLICY IF EXISTS "support_tickets_staff_update" ON "support_tickets";
CREATE POLICY "support_tickets_staff_update" ON "support_tickets"
  FOR UPDATE USING (public.is_fest_staff_global_reader(fest_id))
  WITH CHECK (public.is_fest_staff_global_reader(fest_id));

-- Global read-only audit log and refund history visibility for SRC_2YR, SRC_1YR, SRC, HEAD, SUBHEAD.
DROP POLICY IF EXISTS "audit_logs_fest_staff_read" ON "audit_logs";
CREATE POLICY "audit_logs_fest_staff_read" ON "audit_logs"
  FOR SELECT USING (public.is_fest_staff_global_reader(NULL));

DROP POLICY IF EXISTS "payments_fest_staff_read" ON "payments";
CREATE POLICY "payments_fest_staff_read" ON "payments"
  FOR SELECT USING (public.is_fest_staff_global_reader(NULL));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_app') THEN
    GRANT EXECUTE ON FUNCTION public.tekron_update_event_timings(uuid, timestamptz, timestamptz, timestamptz, timestamptz) TO "nst_app";
    GRANT EXECUTE ON FUNCTION public.is_src(uuid) TO "nst_app";
    GRANT EXECUTE ON FUNCTION public.is_cms_manager(uuid) TO "nst_app";
    GRANT EXECUTE ON FUNCTION public.is_fest_staff_global_reader(uuid) TO "nst_app";
  END IF;
END
$$;
