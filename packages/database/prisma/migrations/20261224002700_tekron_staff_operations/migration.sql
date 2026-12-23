BEGIN;
-- Narrow projections avoid granting staff SELECT on participant profiles,
-- payment payloads and registration secrets.
CREATE FUNCTION public.tekron_roster_phone(member uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT p.phone FROM public.fest_members m JOIN public.participant_profiles p ON p.user_id=m.user_id
 WHERE m.id=member AND m.phone_visible AND EXISTS(
    SELECT FROM public.fest_members a WHERE a.user_id=public.current_user_id() AND a.active AND a.fest_id=m.fest_id
      AND (a.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR
        (a.fest_role IN ('HEAD','SUBHEAD') AND a.department_id=m.department_id AND m.active
          AND m.fest_role IN ('HEAD','SUBHEAD','VOLUNTEER'))));
$$;

CREATE FUNCTION public.tekron_event_lead(ev uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS (SELECT FROM public.events e JOIN public.fest_members a ON a.fest_id=e.fest_id
  WHERE e.id=ev AND e.deleted_at IS NULL AND a.user_id=public.current_user_id() AND a.active AND
    (a.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR (a.fest_role='HEAD' AND a.department_id=e.department_id)));
$$;

CREATE FUNCTION public.tekron_payment_report(event_filter text,status_filter text,term text)
RETURNS TABLE(id uuid,registration_id uuid,participant text,email text,event_id uuid,title text,dept uuid,
 gateway text,order_id text,payment_id text,refund_id text,reason text,refund_error text,
 amount bigint,is_test boolean,status text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT p.id,p.registration_id,u.full_name,u.email,e.id,e.title,e.department_id,p.gateway,p.gateway_order_id,
        p.gateway_payment_id,p.gateway_refund_id,p.refund_reason,p.refund_error,p.amount_paise,p.is_test,p.status::text,p.created_at
 FROM public.payments p JOIN public.event_registrations r ON r.id=p.registration_id
 JOIN public.users u ON u.id=r.user_id JOIN public.events e ON e.id=r.event_id
 WHERE public.tekron_event_lead(e.id) AND (event_filter='' OR e.id::text=event_filter)
   AND (status_filter='' OR p.status::text=status_filter)
   AND (term='' OR strpos(lower(u.full_name),term)>0 OR strpos(lower(u.email),term)>0 OR strpos(lower(p.gateway_order_id),term)>0)
 ORDER BY p.created_at DESC,p.id LIMIT 200;
$$;

CREATE FUNCTION public.tekron_assign_gate(ev uuid,target uuid,permission boolean)
RETURNS TABLE(id uuid,can_checkin boolean,active boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid := public.current_user_id();
BEGIN
 IF actor=target OR NOT EXISTS(
    SELECT FROM public.events e JOIN public.fest_members a ON a.fest_id=e.fest_id
    JOIN public.fest_members m ON m.fest_id=e.fest_id AND m.user_id=target
    WHERE e.id=ev AND e.deleted_at IS NULL AND a.user_id=actor AND a.active
      AND (m.active OR permission IS NULL) AND
      (a.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR
       (a.department_id=e.department_id AND m.department_id=e.department_id AND
        ((a.fest_role='HEAD' AND m.fest_role IN ('SUBHEAD','VOLUNTEER')) OR
         (a.fest_role='SUBHEAD' AND a.can_manage_volunteers AND m.fest_role='VOLUNTEER')))))
 THEN RETURN; END IF;
 IF permission IS NULL THEN
   RETURN QUERY UPDATE public.event_staff s SET active=false,can_checkin=false,can_swag=false,updated_at=now()
     WHERE s.event_id=ev AND s.user_id=target AND s.active RETURNING s.id,s.can_checkin,s.active;
 ELSE
   RETURN QUERY INSERT INTO public.event_staff AS s(event_id,user_id,added_by,can_checkin,active)
     VALUES(ev,target,actor,permission,true) ON CONFLICT(event_id,user_id)
     DO UPDATE SET can_checkin=permission,active=true,added_by=actor,updated_at=now()
     RETURNING s.id,s.can_checkin,s.active;
 END IF;
 IF FOUND THEN
   INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,new_state)
   VALUES(actor,CASE WHEN permission IS NULL THEN 'STAFF_REVOKED' ELSE 'STAFF_ASSIGNED' END,
          'EVENT',ev,jsonb_build_object('userId',target,'canCheckin',permission));
 END IF;
END
$$;

REVOKE ALL ON FUNCTION public.tekron_event_lead(uuid), public.tekron_roster_phone(uuid),
 public.tekron_payment_report(text,text,text), public.tekron_assign_gate(uuid,uuid,boolean) FROM PUBLIC,nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_event_lead(uuid), public.tekron_roster_phone(uuid),
 public.tekron_payment_report(text,text,text), public.tekron_assign_gate(uuid,uuid,boolean) TO nst_app;
COMMIT;
