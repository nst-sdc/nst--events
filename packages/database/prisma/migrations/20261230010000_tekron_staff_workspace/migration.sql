-- Before applying, provision event_staff for each approved Tekron scanner.
-- Prevent changing a live gate policy until assignments have been reviewed.
CREATE OR REPLACE FUNCTION public.tekron_gate_allowed(ev uuid, op text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT FROM public.events e JOIN public.users u ON u.id = public.current_user_id()
    LEFT JOIN public.fest_members m ON m.fest_id=e.fest_id AND m.user_id=u.id AND m.active
    LEFT JOIN public.event_staff a ON a.event_id=e.id AND a.user_id=u.id AND a.active AND (a.expires_at IS NULL OR a.expires_at>now())
    WHERE e.id=ev AND e.deleted_at IS NULL AND e.fest_id IS NOT NULL AND u.deleted_at IS NULL
      AND (op <> 'scan' OR u.global_role='PLATFORM_ADMIN' OR
         (a.can_checkin AND m.id IS NOT NULL) OR NOT EXISTS(SELECT FROM public.fests f WHERE f.id=e.fest_id AND f.slug='tekron'))
      AND op IN ('scan','undo','swag') AND (
        u.global_role='PLATFORM_ADMIN' OR m.fest_role IN ('SRC','SRC_1YR','SRC_2YR')
        OR (m.department_id=e.department_id AND (m.fest_role='HEAD' OR
          (m.fest_role='SUBHEAD' AND CASE WHEN op='swag' THEN m.can_swag_dept ELSE m.can_checkin_dept END)))
        OR CASE op WHEN 'swag' THEN a.can_swag WHEN 'undo' THEN a.can_checkin AND m.fest_role='SUBHEAD'
                   ELSE a.can_checkin END
      )
  );
$$;

CREATE FUNCTION public.tekron_staff_transactions(event_filter text, status_filter text, term text) RETURNS TABLE(id uuid, registration_id uuid, participant text, email text, event_id uuid, title text, dept uuid, gateway text, order_id text, payment_id text, refund_id text, reason text, refund_error text, amount bigint, is_test boolean, status text, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT p.id,p.registration_id,u.full_name,u.email,e.id,e.title,e.department_id,p.gateway,p.gateway_order_id,
        p.gateway_payment_id,p.gateway_refund_id,p.refund_reason,p.refund_error,p.amount_paise,p.is_test,p.status::text,p.created_at
 FROM public.payments p JOIN public.event_registrations r ON r.id=p.registration_id
 JOIN public.users u ON u.id=r.user_id JOIN public.events e ON e.id=r.event_id
 JOIN public.fests f ON f.id=e.fest_id AND f.slug='tekron'
 WHERE public.tekron_event_lead(e.id) AND (event_filter='' OR e.id::text=event_filter)
   AND (status_filter='' OR p.status::text=status_filter)
   AND (term='' OR strpos(lower(u.full_name),term)>0 OR strpos(lower(u.email),term)>0 OR strpos(lower(p.gateway_order_id),term)>0 OR strpos(lower(p.gateway_payment_id),term)>0 OR strpos(lower(p.gateway_refund_id),term)>0 OR p.id::text=term)
;
$$;
REVOKE ALL ON FUNCTION public.tekron_staff_transactions(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_staff_transactions(text,text,text) TO nst_app;
ALTER TABLE public.staff_tasks
 ADD COLUMN checklist jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(checklist)='array' AND jsonb_array_length(checklist)<=30),
 ADD COLUMN depends_on uuid REFERENCES public.staff_tasks(id) ON DELETE SET NULL,
 ADD CONSTRAINT staff_tasks_no_self_dependency CHECK (depends_on IS DISTINCT FROM id);
CREATE INDEX staff_tasks_depends_on_idx ON public.staff_tasks(depends_on);

-- Operators may need the status of a prerequisite managed by someone else.
-- Only return a boolean for a record the current user is entitled to read.
CREATE FUNCTION public.tekron_task_ready(task_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'pg_temp'
 AS $$
 SELECT EXISTS (
  SELECT FROM public.staff_tasks t LEFT JOIN public.staff_tasks p ON p.id=t.depends_on
   WHERE t.id=task_id AND public.can_view_staff_task(t.fest_id,t.department_id,t.assigned_to,t.created_by)
   AND (t.depends_on IS NULL OR (p.fest_id=t.fest_id AND p.status='COMPLETED'))
 )
$$;
REVOKE ALL ON FUNCTION public.tekron_task_ready(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_task_ready(uuid) TO nst_app;
-- Only enrich the visible participant page. Payment references and contact fields stay out of this projection.
CREATE FUNCTION public.tekron_desk_details(ev uuid, registrations uuid[])
 RETURNS TABLE(registration_id uuid,kit_at timestamptz,payment text,certificates bigint,tickets bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','pg_temp'
 AS $$
 SELECT r.id,r.swag_claimed_at,
 (SELECT p.status::text FROM public.payments p WHERE p.registration_id=r.id AND NOT p.is_test AND public.tekron_event_lead(ev) ORDER BY p.created_at DESC,p.id LIMIT 1),
 (SELECT count(*) FROM public.certificates c WHERE c.user_id=r.user_id AND c.event_id=ev AND c.revoked_at IS NULL),
 (SELECT count(*) FROM public.support_tickets s WHERE s.user_id=r.user_id AND s.event_id=ev AND s.status<>'RESOLVED')
 FROM public.event_registrations r WHERE r.event_id=ev AND r.deleted_at IS NULL AND r.id=ANY(registrations)
 AND cardinality(registrations)<=50 AND public.tekron_desk_manager(ev)
$$;
REVOKE ALL ON FUNCTION public.tekron_desk_details(uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_desk_details(uuid,uuid[]) TO nst_app;
