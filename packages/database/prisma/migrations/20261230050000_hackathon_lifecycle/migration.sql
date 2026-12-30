-- Coordinate invitations, admission and final handover across all service instances.
ALTER TABLE public.hackathon_team_meta ADD COLUMN reserve_until timestamptz;

CREATE FUNCTION public.hackathon_entry_allowed(ev uuid,reg uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT NOT EXISTS(SELECT FROM public.hackathon_campuses WHERE event_id=ev)
 OR EXISTS(SELECT FROM public.hackathon_campuses c JOIN public.hackathon_editions e ON e.id=c.edition_id
 JOIN public.event_registrations r ON r.event_id=c.event_id
 JOIN public.teams t ON t.id=r.team_id AND t.event_id=r.event_id AND t.deleted_at IS NULL
 JOIN public.hackathon_team_meta m ON m.team_id=t.id AND m.campus_id=c.id AND m.edition_id=e.id
 WHERE c.event_id=ev AND e.status='ACTIVE' AND r.id=reg AND r.deleted_at IS NULL AND r.registration_status='REGISTERED'
 AND c.current_phase IN ('CHECKIN','OPENING','PS_BRIEFING','HACKING','FINAL_SUBMISSION','DEMOS','JUDGING')
 AND m.track_status IN ('R2_CONFIRMED','R2_CHECKED_IN','FINAL_SUBMITTED','WINNER'));
$$;
REVOKE ALL ON FUNCTION public.hackathon_entry_allowed(uuid,uuid) FROM PUBLIC;

CREATE FUNCTION public.hackathon_guard_checkin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT public.hackathon_entry_allowed(NEW.event_id,NEW.registration_id) THEN
   RAISE EXCEPTION 'Check campus phase, registration and confirmed RSVP' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hackathon_guard_checkin BEFORE INSERT ON public.check_ins
FOR EACH ROW EXECUTE FUNCTION public.hackathon_guard_checkin();

CREATE OR REPLACE FUNCTION public.tekron_gate_admit(ev uuid, reg uuid, via public."CheckInMethod", device text, memo text) RETURNS TABLE(id uuid, server_time timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  actor uuid := public.current_user_id();
  participant uuid;
  award boolean;
BEGIN
  IF public.tekron_gate_allowed(ev,'scan') AND NOT public.hackathon_entry_allowed(ev,reg) THEN
    RAISE EXCEPTION 'Hackathon seat not confirmed' USING ERRCODE='P1003';
  END IF;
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

CREATE OR REPLACE FUNCTION public.tekron_gate_claim(ev uuid, reg uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE actor uuid := public.current_user_id();
BEGIN
  UPDATE public.event_registrations r SET swag_claimed_at=clock_timestamp()
    WHERE public.hackathon_entry_allowed(ev,reg) AND r.id=reg AND r.event_id=ev AND r.user_id<>actor AND r.registration_status='REGISTERED'
      AND r.deleted_at IS NULL AND r.swag_claimed_at IS NULL AND r.checked_in_at IS NOT NULL
      AND EXISTS (SELECT FROM public.check_ins ci WHERE ci.registration_id=reg AND ci.event_id=ev AND ci.user_id=r.user_id)
      AND public.tekron_gate_allowed(ev,'swag');
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id)
    VALUES(actor,'SWAG_CLAIMED','EVENT_REGISTRATION',reg);
  RETURN true;
END
$$;

CREATE OR REPLACE FUNCTION public.hackathon_ticket(cid uuid,token text) RETURNS TABLE(reg_id uuid,attendee text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT r.id,u.full_name FROM public.event_registrations r JOIN public.users u ON u.id=r.user_id
 JOIN public.hackathon_campuses c ON c.event_id=r.event_id
 WHERE public.hackathon_entry_allowed(r.event_id,r.id) AND r.checked_in_at IS NOT NULL AND c.id=cid AND r.ticket_token=token AND r.deleted_at IS NULL AND r.registration_status='REGISTERED'
 AND public.hackathon_scope(cid,ARRAY['HEAD','SUBHEAD','VOLUNTEER']);
$$;

CREATE OR REPLACE FUNCTION public.hackathon_public_winners(p_slug text)
RETURNS TABLE(code text,display_name text,team_id uuid,team_name text,placement integer,label text,prize_note text,published_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT c.code,c.display_name,t.id,t.name,fre.placement,coalesce(fre.label,''),coalesce(fre.prize_note,''),fr.published_at
 FROM public.hackathon_editions e JOIN public.hackathon_campuses c ON c.edition_id=e.id
 JOIN public.events ev ON ev.id=c.event_id AND ev.deleted_at IS NULL AND ev.fest_visibility='PUBLISHED'
 JOIN public.fest_results fr ON fr.event_id=c.event_id AND fr.kind='FINAL' AND fr.status='PUBLISHED'
 JOIN public.fest_result_entries fre ON fre.result_id=fr.id JOIN public.teams t ON t.id=fre.team_id AND t.event_id=c.event_id
 WHERE e.slug=p_slug AND e.status IN ('ACTIVE','ARCHIVED') AND t.deleted_at IS NULL ORDER BY c.sort_order,fre.placement NULLS LAST;
$$;

CREATE OR REPLACE FUNCTION public.hackathon_register() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c public.hackathon_campuses%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' AND (NEW.event_id,NEW.user_id,NEW.team_id,NEW.deleted_at,NEW.registration_status)
    IS NOT DISTINCT FROM (OLD.event_id,OLD.user_id,OLD.team_id,OLD.deleted_at,OLD.registration_status) THEN
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND (NEW.deleted_at IS NOT NULL OR NEW.team_id IS NULL
    OR NEW.registration_status NOT IN ('REGISTERED','PENDING_PAYMENT','WAITLISTED')
    OR (OLD.event_id,OLD.user_id) IS DISTINCT FROM (NEW.event_id,NEW.user_id)) THEN
    DELETE FROM public.hackathon_participants WHERE registration_id=OLD.id;
  END IF;
  IF NEW.deleted_at IS NULL AND NEW.team_id IS NOT NULL
     AND NEW.registration_status IN ('REGISTERED','PENDING_PAYMENT','WAITLISTED') THEN
    SELECT * INTO c FROM public.hackathon_campuses WHERE event_id=NEW.event_id;
    IF FOUND THEN
      IF (TG_OP='INSERT' OR OLD.deleted_at IS NOT NULL OR OLD.team_id IS DISTINCT FROM NEW.team_id
          OR OLD.registration_status NOT IN ('REGISTERED','PENDING_PAYMENT','WAITLISTED'))
         AND NOT EXISTS(SELECT FROM public.hackathon_editions e WHERE e.id=c.edition_id AND e.status='ACTIVE'
           AND (e.reg_opens_at IS NULL OR now()>=e.reg_opens_at) AND (e.reg_closes_at IS NULL OR now()<e.reg_closes_at)
           AND c.current_phase IN ('REGISTRATION','R1_SUBMISSION')) THEN
        RAISE EXCEPTION 'Hackathon registration is closed' USING ERRCODE='23514';
      END IF;
      IF NOT EXISTS (SELECT FROM public.teams WHERE id=NEW.team_id AND event_id=c.event_id AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Team outside campus' USING ERRCODE='23514';
      END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text,1));
      IF EXISTS (SELECT FROM public.hackathon_judge_assignments WHERE edition_id=c.edition_id AND user_id=NEW.user_id AND active) THEN
        RAISE EXCEPTION 'Judge cannot compete' USING ERRCODE='23505';
      END IF;
      INSERT INTO public.hackathon_participants(edition_id,campus_id,user_id,registration_id)
      VALUES(c.edition_id,c.id,NEW.user_id,NEW.id)
      ON CONFLICT(registration_id) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.hackathon_result_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c public.hackathon_campuses%ROWTYPE;
BEGIN
 SELECT * INTO c FROM public.hackathon_campuses WHERE event_id=NEW.event_id;
 IF NOT FOUND OR NEW.status=OLD.status THEN RETURN NEW; END IF;
 IF NOT EXISTS (SELECT FROM public.hackathon_editions WHERE id=c.edition_id AND status='ACTIVE') THEN
   RAISE EXCEPTION 'Edition is not active' USING ERRCODE='23514';
 END IF;
 IF NEW.status='PUBLISHED' THEN
   IF NEW.kind='FINAL' AND (c.current_phase NOT IN ('DEMOS','JUDGING') OR
      (SELECT count(*) FROM public.fest_result_entries WHERE result_id=NEW.id)<>1 OR
      NOT EXISTS(SELECT FROM public.fest_result_entries WHERE result_id=NEW.id AND placement=1)) THEN
     RAISE EXCEPTION 'One first-place winner required per campus' USING ERRCODE='23514';
   END IF;
   IF NEW.kind='SHORTLIST' AND (c.current_phase<>'R1_EVAL' OR
      (SELECT count(*) FROM public.fest_result_entries WHERE result_id=NEW.id)+
      (SELECT count(*) FROM public.hackathon_team_meta WHERE campus_id=c.id AND direct_entry_approved_at IS NOT NULL)>c.shortlist_target_max OR
      EXISTS(SELECT FROM public.fest_result_entries x JOIN public.hackathon_team_meta m ON m.team_id=x.team_id
        WHERE x.result_id=NEW.id AND m.direct_entry_approved_at IS NOT NULL)) THEN
     RAISE EXCEPTION 'Invalid shortlist phase or capacity' USING ERRCODE='23514';
   END IF;
   -- A review may have been reopened and resubmitted after promotion.
   IF EXISTS (SELECT FROM public.hackathon_evaluations v WHERE v.campus_id=c.id
              AND v.round=CASE WHEN NEW.kind='FINAL' THEN 'ROUND_2_FINAL' ELSE 'ROUND_1_PPT' END
              AND v.updated_at>OLD.updated_at AND v.status IN ('SUBMITTED','LOCKED')) THEN
     RAISE EXCEPTION 'Scores changed after promotion' USING ERRCODE='23514';
   END IF;
   IF NOT public.hackathon_ready(c.id,CASE WHEN NEW.kind='FINAL' THEN 'ROUND_2_FINAL' ELSE 'ROUND_1_PPT' END)
   OR EXISTS(SELECT FROM public.fest_result_entries x WHERE x.result_id=NEW.id AND
      (SELECT count(*) FROM public.hackathon_evaluations v JOIN public.hackathon_judge_team_assignments j
       ON j.team_id=v.team_id AND j.round=v.round AND j.judge_user_id=v.judge_user_id
       WHERE v.team_id=x.team_id AND v.campus_id=c.id AND v.status IN ('SUBMITTED','LOCKED')
       AND v.round=CASE WHEN NEW.kind='FINAL' THEN 'ROUND_2_FINAL' ELSE 'ROUND_1_PPT' END
       AND public.hackathon_valid_review(j.assignment_id) AND NOT j.excluded_due_to_coi
       AND public.hackathon_team_eligible(v.team_id,v.round) AND v.weighted_total IS NOT NULL
       AND EXISTS (SELECT FROM public.hackathon_submissions s WHERE s.team_id=v.team_id AND s.round=v.round
         AND s.campus_id=c.id AND s.status IN ('SUBMITTED','LOCKED','LATE')))<2) THEN
     RAISE EXCEPTION 'Incomplete or ineligible hackathon scores' USING ERRCODE='23514';
   END IF;
   IF NOT EXISTS(SELECT FROM public.fest_result_entries WHERE result_id=NEW.id)
   OR EXISTS(SELECT FROM public.fest_result_entries x LEFT JOIN public.teams t ON t.id=x.team_id AND t.event_id=c.event_id AND t.deleted_at IS NULL
     WHERE x.result_id=NEW.id AND (t.id IS NULL OR x.user_id IS NOT NULL))
   OR EXISTS(SELECT FROM public.fest_result_entries WHERE result_id=NEW.id GROUP BY team_id HAVING count(*)>1) THEN
     RAISE EXCEPTION 'Invalid hackathon result entries' USING ERRCODE='23514';
   END IF;
   INSERT INTO public.hackathon_team_meta(team_id,campus_id,edition_id,track_status)
   SELECT x.team_id,c.id,c.edition_id,CASE WHEN NEW.kind='FINAL' THEN 'WINNER' ELSE 'SHORTLISTED' END
   FROM public.fest_result_entries x WHERE x.result_id=NEW.id
   ON CONFLICT(team_id) DO UPDATE SET track_status=excluded.track_status,updated_at=now();
   IF NEW.kind='FINAL' THEN
     INSERT INTO public.hackathon_winner_logistics(edition_id,campus_id,team_id,accommodation_required,accommodation_status)
     SELECT c.edition_id,c.id,x.team_id,c.is_outstation,CASE WHEN c.is_outstation THEN 'PENDING' ELSE 'N_A' END
     FROM public.fest_result_entries x WHERE x.result_id=NEW.id ON CONFLICT(team_id) DO NOTHING;
   END IF;
   INSERT INTO public.notifications(id,user_id,title,body,type,metadata,idempotency_key)
   SELECT gen_random_uuid(),r.user_id,CASE WHEN NEW.kind='FINAL' THEN 'Campus result published' ELSE 'Round 1 decision' END,
     CASE WHEN NEW.kind='FINAL' THEN 'The campus result is available. Check your team hub for next steps.'
     WHEN m.track_status IN ('SHORTLISTED','BYPASSED_DIRECT') THEN 'Your team has a Round 2 invitation. Confirm attendance in the team hub when RSVP opens.'
     ELSE 'Your team was not selected in this shortlist. Check the hub for any reserve offer.' END,
     'TEKRON_HACKATHON',jsonb_build_object('schema_version',1,'routing',jsonb_build_object('target','/tekron/hackathon/me?edition='||e.slug)),
     'hack-result:'||NEW.id::text||':'||NEW.published_at::text||':'||r.user_id::text
   FROM public.event_registrations r JOIN public.hackathon_editions e ON e.id=c.edition_id
   LEFT JOIN public.hackathon_team_meta m ON m.team_id=r.team_id AND m.campus_id=c.id
   WHERE r.event_id=c.event_id AND r.registration_status='REGISTERED' AND r.deleted_at IS NULL;
 ELSIF OLD.status='PUBLISHED' THEN
   PERFORM 1 FROM public.hackathon_winner_logistics WHERE campus_id=c.id FOR UPDATE;
   IF NEW.kind='FINAL' AND EXISTS(SELECT FROM public.hackathon_winner_logistics WHERE campus_id=c.id AND
     (locked_at IS NOT NULL OR tekron_pass_status='ISSUED' OR accommodation_status='CONFIRMED' OR travel_status IN ('BOOKED','CONFIRMED'))) THEN
      RAISE EXCEPTION 'Cannot withdraw fulfilled awards' USING ERRCODE='23514';
   END IF;
   IF NEW.kind='SHORTLIST' THEN
     IF c.current_phase NOT IN ('R1_EVAL','SHORTLISTED') THEN
       RAISE EXCEPTION 'Admission roster is frozen' USING ERRCODE='23514';
     END IF;
     UPDATE public.hackathon_team_meta SET track_status='R1_SUBMITTED',reserve_until=NULL,r2_confirmed_at=NULL,r2_confirmed_by=NULL,updated_at=now()
       WHERE campus_id=c.id AND direct_entry_approved_at IS NULL AND track_status IN ('SHORTLISTED','R2_CONFIRMED','R2_DECLINED','WAITLISTED');
     UPDATE public.hackathon_campuses SET current_phase='R1_EVAL',phase_started_at=now(),phase_ends_at=NULL WHERE id=c.id;
   ELSIF c.current_phase='COMPLETED' THEN
     UPDATE public.hackathon_campuses SET current_phase='JUDGING',phase_started_at=now(),phase_ends_at=NULL WHERE id=c.id;
   END IF;
   UPDATE public.hackathon_team_meta SET track_status=CASE WHEN NEW.kind='FINAL' THEN 'FINAL_SUBMITTED' ELSE 'R1_SUBMITTED' END,
     updated_at=now() WHERE campus_id=c.id AND team_id IN (SELECT team_id FROM public.fest_result_entries WHERE result_id=NEW.id)
     AND ((NEW.kind='FINAL' AND track_status='WINNER') OR (NEW.kind='SHORTLIST' AND track_status IN ('SHORTLISTED','R2_CONFIRMED','R2_DECLINED')));
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION public.hackathon_award_ready(tid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_team_meta m JOIN public.hackathon_editions e ON e.id=m.edition_id
 JOIN public.hackathon_campuses c ON c.id=m.campus_id JOIN public.fest_results f ON f.event_id=c.event_id
 WHERE m.team_id=tid AND m.track_status='WINNER' AND e.status='ACTIVE' AND f.kind='FINAL' AND f.status='PUBLISHED'
 AND now()>=f.published_at+make_interval(mins=>e.appeal_window_minutes)
 AND NOT EXISTS(SELECT FROM public.hackathon_appeals a WHERE a.campus_id=c.id AND a.status IN ('OPEN','REVIEWING'))
 AND public.hackathon_scope(c.id,ARRAY['HEAD']));
$$;
REVOKE ALL ON FUNCTION public.hackathon_award_ready(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hackathon_award_ready(uuid) TO nst_app;

CREATE FUNCTION public.hackathon_guard_handover() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM public.fest_results f JOIN public.hackathon_campuses c ON c.event_id=f.event_id WHERE f.id=NEW.result_id) THEN RETURN NEW; END IF;
 IF NOT NEW.prize_handed_over OR NOT public.hackathon_award_ready(NEW.team_id)
 OR NOT EXISTS(SELECT FROM public.fest_results WHERE id=NEW.result_id AND kind='FINAL' AND status='PUBLISHED') THEN
   RAISE EXCEPTION 'Handover requires settled final awards' USING ERRCODE='23514';
 END IF;
 UPDATE public.hackathon_winner_logistics SET locked_at=now(),updated_at=now()
 WHERE team_id=NEW.team_id AND verification_status='VERIFIED' AND tekron_pass_status='ISSUED'
 AND (NOT accommodation_required OR accommodation_status IN ('CONFIRMED','CANCELLED')) AND locked_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Check winner documents, passes and accommodation' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hackathon_guard_handover BEFORE UPDATE OF prize_handed_over ON public.fest_result_entries
FOR EACH ROW WHEN (NEW.prize_handed_over IS DISTINCT FROM OLD.prize_handed_over) EXECUTE FUNCTION public.hackathon_guard_handover();
