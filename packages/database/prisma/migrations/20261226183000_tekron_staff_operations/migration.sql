BEGIN;
CREATE TABLE public.staff_operations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 fest_id uuid NOT NULL REFERENCES public.fests(id),
 department_id uuid REFERENCES public.departments(id),
 author_id uuid NOT NULL REFERENCES public.users(id),
 kind text NOT NULL CHECK(kind IN ('NOTICE','URGENT','CHECKLIST','INVENTORY','HANDOVER','BREAK','HELP','APPROVAL','REPLACEMENT')),
 title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 3 AND 160),
 detail text NOT NULL CHECK(char_length(detail)<=1200),
 quantity int NOT NULL DEFAULT 0 CHECK(quantity BETWEEN 0 AND 1000000),
 state text NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','DONE','APPROVED','DECLINED')),
 version int NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX staff_operations_fest_time ON public.staff_operations(fest_id,updated_at DESC);
CREATE TABLE public.staff_operation_reads (
 operation_id uuid REFERENCES public.staff_operations(id) ON DELETE CASCADE,
 user_id uuid REFERENCES public.users(id),
 read_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(operation_id,user_id)
);
CREATE FUNCTION public.tekron_ops_scope(f uuid,d uuid,manager boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS (SELECT FROM public.fest_members m WHERE m.user_id=public.current_user_id()
 AND m.fest_id=f AND m.active AND (m.fest_role IN ('SRC','SRC_1YR','SRC_2YR')
 OR (NOT manager AND d IS NULL) OR (d=m.department_id AND (NOT manager OR m.fest_role IN ('HEAD','SUBHEAD')))))
$$;
REVOKE ALL ON FUNCTION public.tekron_ops_scope(uuid,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_ops_scope(uuid,uuid,boolean) TO nst_app;
ALTER TABLE public.staff_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_operations FORCE ROW LEVEL SECURITY;
CREATE POLICY ops_read ON public.staff_operations FOR SELECT USING (
 public.tekron_ops_scope(fest_id,department_id,false) AND
 (kind NOT IN ('BREAK','APPROVAL','HELP','REPLACEMENT') OR author_id=public.current_user_id() OR public.tekron_ops_scope(fest_id,department_id,true)));
CREATE POLICY ops_create ON public.staff_operations FOR INSERT WITH CHECK (
 author_id=public.current_user_id() AND state='OPEN' AND version=1 AND
 public.tekron_ops_scope(fest_id,department_id,kind IN ('NOTICE','URGENT','INVENTORY','CHECKLIST') OR (kind='HANDOVER' AND department_id IS NULL)));
CREATE POLICY ops_manage ON public.staff_operations FOR UPDATE USING (
 public.tekron_ops_scope(fest_id,department_id,true) AND
 (kind NOT IN ('BREAK','APPROVAL','REPLACEMENT') OR author_id<>public.current_user_id()));
ALTER TABLE public.staff_operation_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_operation_reads FORCE ROW LEVEL SECURITY;
CREATE POLICY ops_receipt_read ON public.staff_operation_reads FOR SELECT USING (
 user_id=public.current_user_id() OR EXISTS (SELECT FROM public.staff_operations o WHERE o.id=operation_id AND public.tekron_ops_scope(o.fest_id,o.department_id,true)));
CREATE POLICY ops_receipt_create ON public.staff_operation_reads FOR INSERT WITH CHECK (
 user_id=public.current_user_id() AND EXISTS (SELECT FROM public.staff_operations o WHERE o.id=operation_id AND o.kind IN ('NOTICE','URGENT')));
GRANT SELECT,INSERT,UPDATE(state,quantity,version,updated_at) ON public.staff_operations TO nst_app;
GRANT SELECT,INSERT ON public.staff_operation_reads TO nst_app;

-- Fan out in one statement. Jobs and notices commit together with the source change.
CREATE FUNCTION public.tekron_ops_notify() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE recipient uuid; heading text; destination text; managers boolean:=false;
BEGIN
 IF NOT EXISTS(SELECT FROM public.fests WHERE id=NEW.fest_id AND slug='tekron') THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='staff_operations' THEN
   destination:='/tekron/staff/operations';
   IF TG_OP='UPDATE' THEN
     IF NEW.state=OLD.state THEN RETURN NEW; END IF;
     recipient:=NEW.author_id;
     heading:='Request updated · '||NEW.state;
   ELSE
     managers:=NEW.kind IN ('HELP','BREAK','APPROVAL','REPLACEMENT');
     IF NOT managers AND NEW.kind NOT IN ('NOTICE','URGENT') THEN RETURN NEW; END IF;
     heading:='Staff · '||NEW.kind;
   END IF;
 ELSE
   IF TG_OP='UPDATE' AND NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to THEN RETURN NEW; END IF;
   recipient:=NEW.assigned_to;
   destination:=CASE WHEN TG_TABLE_NAME='staff_tasks' THEN '/tekron/staff/tasks' ELSE '/tekron/staff/shifts' END;
   heading:=CASE WHEN TG_TABLE_NAME='staff_tasks' THEN 'Task assigned' ELSE 'Shift assigned' END;
 END IF;
 WITH audience AS (
  SELECT DISTINCT m.user_id FROM public.fest_members m
  WHERE m.active AND m.user_id IS NOT NULL AND m.fest_id=NEW.fest_id
  AND ((recipient IS NOT NULL AND m.user_id=recipient) OR
    (recipient IS NULL AND (m.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR
     ((NEW.department_id IS NULL OR NEW.department_id=m.department_id)
      AND (NOT managers OR (NEW.department_id IS NOT NULL AND m.fest_role IN ('HEAD','SUBHEAD')))))))
 ), inserted AS (
  INSERT INTO public.notifications(id,user_id,title,body,type,metadata,idempotency_key)
  SELECT gen_random_uuid(),user_id,heading,CASE WHEN managers THEN 'Open staff operations to review.' ELSE NEW.title END,'TEKRON_STAFF',
   jsonb_build_object('schema_version',1,'routing',jsonb_build_object('target',destination,'fallback','/tekron/staff')),
   'ops:'||NEW.id||':'||NEW.version||':'||user_id FROM audience
  ON CONFLICT (idempotency_key) DO NOTHING RETURNING id,user_id,idempotency_key
 )
 INSERT INTO public.notification_jobs(id,payload,idempotency_key)
 SELECT gen_random_uuid(),jsonb_build_object('notification_id',i.id,'user_id',i.user_id),'job:'||i.idempotency_key
 FROM inserted i WHERE NOT EXISTS(SELECT FROM public.notification_preferences p WHERE p.user_id=i.user_id AND NOT p.push_enabled)
 ON CONFLICT (idempotency_key) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tekron_ops_notify() FROM PUBLIC;
CREATE TRIGGER staff_operations_notify AFTER INSERT OR UPDATE OF state ON public.staff_operations FOR EACH ROW EXECUTE FUNCTION public.tekron_ops_notify();
CREATE TRIGGER staff_task_notify AFTER INSERT OR UPDATE OF assigned_to ON public.staff_tasks FOR EACH ROW EXECUTE FUNCTION public.tekron_ops_notify();
CREATE TRIGGER staff_shift_notify AFTER INSERT OR UPDATE OF assigned_to ON public.staff_shifts FOR EACH ROW EXECUTE FUNCTION public.tekron_ops_notify();

-- Per-event records live outside the registration table. A meal is issued once.
CREATE TABLE public.tekron_desk_actions (
 registration_id uuid NOT NULL REFERENCES public.event_registrations(id) ON DELETE CASCADE,
 action text NOT NULL CHECK(action IN ('MEAL','EXIT','RESEND','PROMOTE')),
 actor_id uuid NOT NULL REFERENCES public.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(registration_id,action)
);
REVOKE ALL ON public.tekron_desk_actions FROM PUBLIC,nst_app;
CREATE FUNCTION public.tekron_desk_manager(ev uuid) RETURNS boolean LANGUAGE sql STABLE
SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS (SELECT FROM public.events e JOIN public.fests f ON f.id=e.fest_id
 JOIN public.fest_members m ON m.fest_id=e.fest_id
 WHERE e.id=ev AND e.deleted_at IS NULL AND f.slug='tekron'
 AND m.active AND m.user_id=public.current_user_id() AND
 (m.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR (m.fest_role='HEAD' AND m.department_id=e.department_id)))
$$;
-- A different manager must approve an event-level entry restriction.
CREATE TABLE public.tekron_entry_reviews (
 event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
 participant uuid NOT NULL REFERENCES public.users(id),
 requested_by uuid NOT NULL REFERENCES public.users(id),
 reason text NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 400),
 status text NOT NULL CHECK(status IN ('PENDING','BLOCKED')),
 PRIMARY KEY(event_id,participant)
);
REVOKE ALL ON public.tekron_entry_reviews FROM PUBLIC,nst_app;
CREATE FUNCTION public.tekron_review_entry(ev uuid,reg uuid,decision text,reason_text text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=public.current_user_id(); target uuid; previous public.tekron_entry_reviews%ROWTYPE;
BEGIN
 IF NOT public.tekron_desk_manager(ev) THEN RETURN false; END IF;
 SELECT r.user_id INTO target FROM public.event_registrations r WHERE r.id=reg AND r.event_id=ev
 AND r.user_id<>actor AND r.deleted_at IS NULL AND r.registration_status='REGISTERED' AND r.checked_in_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO previous FROM public.tekron_entry_reviews WHERE event_id=ev AND participant=target FOR UPDATE;
 IF decision='REQUEST_BLOCK' AND previous.status IS NULL AND char_length(btrim(reason_text)) BETWEEN 5 AND 400 THEN
   INSERT INTO public.tekron_entry_reviews VALUES(ev,target,actor,btrim(reason_text),'PENDING');
 ELSIF decision='APPROVE_BLOCK' AND previous.status='PENDING' AND previous.requested_by<>actor THEN
   UPDATE public.tekron_entry_reviews SET status='BLOCKED' WHERE event_id=ev AND participant=target;
 ELSIF decision='CLEAR_BLOCK' AND previous.status IS NOT NULL THEN
   DELETE FROM public.tekron_entry_reviews WHERE event_id=ev AND participant=target;
 ELSE RETURN false;
 END IF;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,previous_state,new_state)
 VALUES(actor,'STAFF_'||decision,'EVENT_REGISTRATION',reg,jsonb_build_object('status',previous.status),
 jsonb_build_object('eventId',ev,'reason',coalesce(previous.reason,reason_text)));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.tekron_review_entry(uuid,uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_review_entry(uuid,uuid,text,text) TO nst_app;
CREATE FUNCTION public.tekron_check_entry_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT FROM public.tekron_entry_reviews WHERE event_id=NEW.event_id AND participant=NEW.user_id AND status='BLOCKED') THEN
   RAISE EXCEPTION 'Entry restricted' USING ERRCODE='P1002';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tekron_check_entry_review() FROM PUBLIC;
CREATE TRIGGER tekron_entry_review BEFORE INSERT ON public.check_ins FOR EACH ROW EXECUTE FUNCTION public.tekron_check_entry_review();

CREATE FUNCTION public.tekron_desk_rows(ev uuid)
RETURNS TABLE(reg uuid,participant text,ticket text,team text,status text,checked timestamptz,
 gate text,meal boolean,departed boolean,position_no int,capacity int,can_promote boolean,review text,reason text,requested_by_me boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT r.id,coalesce(u.full_name,'Participant'),coalesce(r.ticket_code,''),coalesce(t.name,''),
 r.registration_status::text,r.checked_in_at,coalesce(c.device_id,''),a.registration_id IS NOT NULL,
 x.registration_id IS NOT NULL,r.waitlist_position,least(e.max_capacity,e.max_participants),
 NOT e.is_paid AND e.registration_type='INDIVIDUAL' AND r.team_id IS NULL,
 coalesce(v.status,''),coalesce(v.reason,''),coalesce(v.requested_by=public.current_user_id(),false)
 FROM public.event_registrations r JOIN public.events e ON e.id=r.event_id
 JOIN public.users u ON u.id=r.user_id AND u.deleted_at IS NULL
 LEFT JOIN public.tekron_entry_reviews v ON v.event_id=ev AND v.participant=r.user_id
 LEFT JOIN public.teams t ON t.id=r.team_id AND t.event_id=ev
 LEFT JOIN public.check_ins c ON c.registration_id=r.id AND c.event_id=ev
 LEFT JOIN public.tekron_desk_actions a ON a.registration_id=r.id AND a.action='MEAL'
 LEFT JOIN public.tekron_desk_actions x ON x.registration_id=r.id AND x.action='EXIT' AND x.created_at>=r.checked_in_at
 WHERE r.event_id=ev AND r.deleted_at IS NULL AND public.tekron_desk_manager(ev)
 ORDER BY r.waitlist_position NULLS LAST,r.registered_at,r.id
$$;

CREATE FUNCTION public.tekron_desk_record(ev uuid,reg uuid,op text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=public.current_user_id(); attendee public.event_registrations%ROWTYPE;
 event_row public.events%ROWTYPE; category text;
BEGIN
 IF NOT public.tekron_desk_manager(ev) OR op NOT IN ('RESEND','EXIT','MEAL','PROMOTE') THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(ev::text,0));
 SELECT * INTO event_row FROM public.events WHERE id=ev AND deleted_at IS NULL FOR NO KEY UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO attendee FROM public.event_registrations WHERE id=reg AND event_id=ev AND deleted_at IS NULL AND user_id<>actor FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF op='PROMOTE' THEN
  IF attendee.registration_status<>'WAITLISTED' OR attendee.team_id IS NOT NULL OR event_row.is_paid
    OR event_row.registration_type<>'INDIVIDUAL' OR event_row.end_time<=now()
    OR event_row.fest_visibility IS DISTINCT FROM 'PUBLISHED' OR event_row.state<>'PUBLISHED'
    OR public.tekron_event_active_seat_count(ev)>=least(event_row.max_capacity,event_row.max_participants)
    OR reg IS DISTINCT FROM (SELECT r.id FROM public.event_registrations r WHERE r.event_id=ev
     AND r.registration_status='WAITLISTED' AND r.deleted_at IS NULL ORDER BY r.waitlist_position,r.registered_at,r.id LIMIT 1)
  THEN RETURN false; END IF;
  UPDATE public.event_registrations SET registration_status='REGISTERED',waitlist_position=NULL WHERE id=reg;
  UPDATE public.events SET registration_count=(SELECT count(*) FROM public.event_registrations WHERE event_id=ev AND registration_status='REGISTERED' AND deleted_at IS NULL) WHERE id=ev;
  category:='WAITLIST_PROMOTED';
 ELSIF attendee.registration_status<>'REGISTERED' THEN RETURN false;
 ELSIF op='RESEND' THEN category:='BOOKING_CONFIRMED';
 ELSIF EXISTS(SELECT FROM public.tekron_desk_actions WHERE registration_id=reg AND action='EXIT' AND created_at>=attendee.checked_in_at) THEN RETURN false;
 ELSIF attendee.checked_in_at IS NULL OR NOT EXISTS (SELECT FROM public.check_ins WHERE registration_id=reg AND event_id=ev) THEN RETURN false;
 END IF;
 INSERT INTO public.tekron_desk_actions(registration_id,action,actor_id) VALUES(reg,op,actor)
 ON CONFLICT(registration_id,action) DO UPDATE SET created_at=now(),actor_id=excluded.actor_id
 WHERE (excluded.action='RESEND' AND public.tekron_desk_actions.created_at<now()-interval '10 minutes')
    OR (excluded.action='EXIT' AND public.tekron_desk_actions.created_at<attendee.checked_in_at);
 IF NOT FOUND THEN
  IF op='PROMOTE' THEN RAISE EXCEPTION 'Duplicate promotion'; END IF;
  RETURN false;
 END IF;
 IF category IS NOT NULL THEN
  INSERT INTO public.jobs(kind,payload) VALUES('email.send',jsonb_build_object('category',category,'registrationId',reg,'eventId',ev,'idempotencyKey',category||':'||reg||':'||gen_random_uuid()));
 END IF;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,new_state)
 VALUES(actor,'STAFF_'||op,'EVENT_REGISTRATION',reg,jsonb_build_object('eventId',ev,'festId',event_row.fest_id));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.tekron_desk_manager(uuid),public.tekron_desk_rows(uuid),public.tekron_desk_record(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_desk_manager(uuid),public.tekron_desk_rows(uuid),public.tekron_desk_record(uuid,uuid,text) TO nst_app;

-- Expiry is evaluated on every permission check, including database gate calls.
ALTER TABLE public.event_staff ADD COLUMN expires_at timestamptz;
CREATE OR REPLACE FUNCTION public.can_checkin(p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  SELECT public.is_src((SELECT fest_id FROM events WHERE id = p_event_id))
    OR EXISTS (
      SELECT 1 FROM event_staff es
      WHERE es.event_id = p_event_id
        AND es.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND es.can_checkin = true
        AND es.active = true AND (es.expires_at IS NULL OR es.expires_at>now())
    );
$$;
CREATE OR REPLACE FUNCTION public.can_manage_staff_incident(p_fest_id uuid, p_dept_id uuid, p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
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
        JOIN public.event_staff es ON es.user_id = fm.user_id AND es.event_id = p_event_id AND es.active = true AND (es.expires_at IS NULL OR es.expires_at>now())
        WHERE fm.fest_id = p_fest_id
          AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND fm.active = true
          AND fm.fest_role = 'SUBHEAD'
      )
    )
  );
$$;
CREATE OR REPLACE FUNCTION public.can_report_staff_incident(p_fest_id uuid, p_dept_id uuid, p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT (
    public.can_manage_staff_incident(p_fest_id, p_dept_id, p_event_id)
    OR (
      p_event_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.fest_members fm
        JOIN public.event_staff es ON es.user_id = fm.user_id AND es.event_id = p_event_id AND es.active = true AND (es.expires_at IS NULL OR es.expires_at>now())
        WHERE fm.fest_id = p_fest_id
          AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND fm.active = true
          AND fm.fest_role = 'VOLUNTEER'
      )
    )
  );
$$;
CREATE OR REPLACE FUNCTION public.tekron_gate_allowed(ev uuid, op text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT FROM public.events e JOIN public.users u ON u.id = public.current_user_id()
    LEFT JOIN public.fest_members m ON m.fest_id=e.fest_id AND m.user_id=u.id AND m.active
    LEFT JOIN public.event_staff a ON a.event_id=e.id AND a.user_id=u.id AND a.active AND (a.expires_at IS NULL OR a.expires_at>now())
    WHERE e.id=ev AND e.deleted_at IS NULL AND e.fest_id IS NOT NULL AND u.deleted_at IS NULL
      AND op IN ('scan','undo','swag') AND (
        u.global_role='PLATFORM_ADMIN' OR m.fest_role IN ('SRC','SRC_1YR','SRC_2YR')
        OR (m.department_id=e.department_id AND (m.fest_role='HEAD' OR
          (m.fest_role='SUBHEAD' AND CASE WHEN op='swag' THEN m.can_swag_dept ELSE m.can_checkin_dept END)))
        OR CASE op WHEN 'swag' THEN a.can_swag WHEN 'undo' THEN a.can_checkin AND m.fest_role='SUBHEAD'
                   ELSE a.can_checkin END
      )
  );
$$;

CREATE FUNCTION public.tekron_set_gate_access(ev uuid,target uuid,scan boolean,kit boolean,until_at timestamptz)
RETURNS TABLE(id uuid,can_checkin boolean,active boolean) LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE assignment uuid;
BEGIN
 IF scan IS NULL OR until_at<=now() THEN RETURN; END IF;
 SELECT a.id INTO assignment FROM public.tekron_assign_gate(ev,target,scan) a;
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY UPDATE public.event_staff s SET can_swag=coalesce(kit,s.can_swag),expires_at=until_at
 WHERE s.id=assignment RETURNING s.id,s.can_checkin,s.active;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,new_state)
 VALUES(public.current_user_id(),'STAFF_GATE_ACCESS','EVENT',ev,
 jsonb_build_object('userId',target,'expiresAt',until_at,'canSwag',kit,'canCheckin',scan));
END $$;
REVOKE ALL ON FUNCTION public.tekron_set_gate_access(uuid,uuid,boolean,boolean,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_set_gate_access(uuid,uuid,boolean,boolean,timestamptz) TO nst_app;
CREATE FUNCTION public.tekron_end_assignments() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF OLD.active AND NOT EXISTS(SELECT FROM public.fest_members WHERE user_id=OLD.user_id AND fest_id=OLD.fest_id AND active) THEN
   UPDATE public.event_staff s SET active=false,can_checkin=false,can_swag=false,updated_at=now()
   FROM public.events e WHERE e.id=s.event_id AND e.fest_id=OLD.fest_id AND s.user_id=OLD.user_id AND s.active;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.tekron_end_assignments() FROM PUBLIC;
CREATE TRIGGER tekron_membership_revoked AFTER UPDATE OF active,user_id OR DELETE ON public.fest_members
FOR EACH ROW EXECUTE FUNCTION public.tekron_end_assignments();
COMMIT;
