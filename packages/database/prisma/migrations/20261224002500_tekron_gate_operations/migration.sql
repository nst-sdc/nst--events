-- Roster access is narrower than SELECT on event_registrations. Never grant
-- staff general registration updates or include ticket secrets in search.
BEGIN;
CREATE FUNCTION public.tekron_gate_allowed(ev uuid, op text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM public.events e JOIN public.users u ON u.id = public.current_user_id()
    LEFT JOIN public.fest_members m ON m.fest_id=e.fest_id AND m.user_id=u.id AND m.active
    LEFT JOIN public.event_staff a ON a.event_id=e.id AND a.user_id=u.id AND a.active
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

CREATE FUNCTION public.tekron_gate_ticket(ev uuid, reg uuid)
RETURNS TABLE (participant uuid, status text, secret text, full_name text, organisation text,
               team text, starts timestamptz, ends timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.user_id,r.registration_status::text,coalesce(r.ticket_secret,''),u.full_name,
         coalesce(o.name,pp.organisation_raw,'Independent'),t.name,e.start_time,e.end_time
  FROM public.event_registrations r JOIN public.events e ON e.id=r.event_id
  JOIN public.users u ON u.id=r.user_id AND u.deleted_at IS NULL
  LEFT JOIN public.participant_profiles pp ON pp.user_id=u.id
  LEFT JOIN public.organisations o ON o.id=pp.organisation_id
  LEFT JOIN public.teams t ON t.id=r.team_id
  WHERE r.id=reg AND r.event_id=ev AND r.deleted_at IS NULL
    AND e.state='PUBLISHED' AND e.fest_visibility='PUBLISHED'
    AND public.tekron_gate_allowed(ev,'scan')
  FOR UPDATE OF r;
$$;

CREATE FUNCTION public.tekron_gate_search(ev uuid, pattern text)
RETURNS TABLE (id uuid, name text, email text, organisation text, status text, code text,
               team text, checked_at timestamptz, claimed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.id,u.full_name,u.email,coalesce(o.name,pp.organisation_raw,'Independent'),
         r.registration_status::text,r.ticket_code,t.name,r.checked_in_at,r.swag_claimed_at
  FROM public.event_registrations r JOIN public.users u ON u.id=r.user_id AND u.deleted_at IS NULL
  LEFT JOIN public.participant_profiles pp ON pp.user_id=u.id
  LEFT JOIN public.organisations o ON o.id=pp.organisation_id
  LEFT JOIN public.teams t ON t.id=r.team_id
  WHERE r.event_id=ev AND r.deleted_at IS NULL AND public.tekron_gate_allowed(ev,'scan')
    AND (u.full_name ILIKE pattern OR u.email ILIKE pattern OR r.ticket_code ILIKE pattern OR pp.phone LIKE pattern)
  ORDER BY u.full_name,r.id LIMIT 20;
$$;

CREATE FUNCTION public.tekron_gate_stats(ev uuid)
RETURNS TABLE (confirmed bigint, waitlisted bigint, pending bigint, checked bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*) FILTER (WHERE registration_status='REGISTERED'),
         count(*) FILTER (WHERE registration_status='WAITLISTED'),
         count(*) FILTER (WHERE registration_status='PENDING_PAYMENT'),
         count(*) FILTER (WHERE checked_in_at IS NOT NULL)
  FROM public.event_registrations WHERE event_id=ev AND deleted_at IS NULL
    AND public.tekron_gate_allowed(ev,'scan');
$$;

CREATE FUNCTION public.tekron_gate_admit(ev uuid, reg uuid, via public."CheckInMethod", device text, memo text)
RETURNS TABLE (id uuid, server_time timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor uuid := public.current_user_id();
  participant uuid;
  award boolean;
BEGIN
  SELECT r.user_id,e.award_participation_points INTO participant,award
    FROM public.event_registrations r JOIN public.events e ON r.event_id=e.id
    WHERE r.id=reg AND r.event_id=ev AND r.user_id<>actor AND r.registration_status='REGISTERED'
      AND r.deleted_at IS NULL AND r.checked_in_at IS NULL AND e.state='PUBLISHED'
      AND e.fest_visibility='PUBLISHED' AND clock_timestamp()>=e.start_time-interval '1 hour'
      AND clock_timestamp()<e.end_time AND public.tekron_gate_allowed(ev,'scan')
    FOR UPDATE OF r;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.check_ins AS ci (event_id,user_id,registration_id,method,by_user_id,device_id,note)
    VALUES (ev,participant,reg,via,actor,device,memo)
    ON CONFLICT (event_id,user_id) DO NOTHING RETURNING ci.id,ci.server_time INTO id,server_time;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.event_registrations r SET checked_in_at=server_time WHERE r.id=reg;
  IF award THEN
    INSERT INTO public.points_ledger (event_id,user_id,source,points)
      VALUES (ev,participant,'PARTICIPATION',1) ON CONFLICT (event_id,user_id,source) DO NOTHING;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,new_state)
    VALUES(actor,'CHECK_IN_CREATED','CHECK_IN',id,jsonb_build_object('registrationId',reg,'method',via));
  RETURN NEXT;
END
$$;

CREATE FUNCTION public.tekron_gate_claim(ev uuid, reg uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor uuid := public.current_user_id();
BEGIN
  UPDATE public.event_registrations r SET swag_claimed_at=clock_timestamp()
    WHERE r.id=reg AND r.event_id=ev AND r.user_id<>actor AND r.registration_status='REGISTERED'
      AND r.deleted_at IS NULL AND r.swag_claimed_at IS NULL AND r.checked_in_at IS NOT NULL
      AND EXISTS (SELECT FROM public.check_ins ci WHERE ci.registration_id=reg AND ci.event_id=ev AND ci.user_id=r.user_id)
      AND public.tekron_gate_allowed(ev,'swag');
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id)
    VALUES(actor,'SWAG_CLAIMED','EVENT_REGISTRATION',reg);
  RETURN true;
END
$$;

CREATE FUNCTION public.tekron_gate_undo(scan uuid, reason text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  entry public.check_ins%ROWTYPE;
  team uuid;
BEGIN
  SELECT * INTO entry FROM public.check_ins WHERE id=scan AND public.tekron_gate_allowed(event_id,'undo');
  IF NOT FOUND OR reason IS NULL OR length(trim(reason)) NOT BETWEEN 3 AND 500 THEN RETURN 'missing'; END IF;
  SELECT team_id INTO team FROM public.event_registrations WHERE id=entry.registration_id FOR UPDATE;
  IF EXISTS (SELECT FROM public.fest_result_entries fre JOIN public.fest_results fr ON fr.id=fre.result_id
             WHERE fr.event_id=entry.event_id AND fr.status='PUBLISHED'
               AND (fre.user_id=entry.user_id OR fre.team_id=team)) THEN RETURN 'published'; END IF;
  DELETE FROM public.check_ins WHERE id=scan;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  UPDATE public.event_registrations SET checked_in_at=NULL WHERE id=entry.registration_id;
  DELETE FROM public.points_ledger WHERE event_id=entry.event_id AND user_id=entry.user_id AND source='PARTICIPATION';
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,new_state)
    VALUES(public.current_user_id(),'CHECK_IN_UNDONE','CHECK_IN',scan,
           jsonb_build_object('reason',reason,'registrationId',entry.registration_id,'eventId',entry.event_id));
  RETURN 'undone';
END
$$;
REVOKE ALL ON FUNCTION public.tekron_gate_allowed(uuid,text) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_gate_allowed(uuid,text) TO nst_app;
REVOKE ALL ON FUNCTION public.tekron_gate_ticket(uuid,uuid) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_gate_ticket(uuid,uuid) TO nst_app;
REVOKE ALL ON FUNCTION public.tekron_gate_search(uuid,text) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_gate_search(uuid,text) TO nst_app;
REVOKE ALL ON FUNCTION public.tekron_gate_stats(uuid) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_gate_stats(uuid) TO nst_app;
REVOKE ALL ON FUNCTION public.tekron_gate_admit(uuid,uuid,public."CheckInMethod",text,text) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_gate_admit(uuid,uuid,public."CheckInMethod",text,text) TO nst_app;
REVOKE ALL ON FUNCTION public.tekron_gate_claim(uuid,uuid) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_gate_claim(uuid,uuid) TO nst_app;
REVOKE ALL ON FUNCTION public.tekron_gate_undo(uuid,text) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_gate_undo(uuid,text) TO nst_app;
COMMIT;
