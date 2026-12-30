-- Use the published campaign slug to isolate the January registration dates.
-- Keep manual closures and unrelated editions intact.
CREATE FUNCTION public.tekron_january_window() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.slug='nst-tekron-2027-agentic-ai' AND NEW.status<>'ARCHIVED' THEN
  NEW.reg_opens_at:='2027-01-04 00:00:00+05:30'::timestamptz;
  NEW.reg_closes_at:='2027-01-11 00:00:00+05:30'::timestamptz;
  NEW.r1_opens_at:=coalesce(NEW.r1_opens_at,NEW.reg_closes_at);
  NEW.r1_closes_at:=coalesce(NEW.r1_closes_at,'2027-01-14 00:00:00+05:30'::timestamptz);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tekron_january_window BEFORE INSERT OR UPDATE OF reg_opens_at,reg_closes_at,status ON public.hackathon_editions
FOR EACH ROW EXECUTE FUNCTION public.tekron_january_window();

CREATE FUNCTION public.tekron_january_publish() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.slug='nst-tekron-2027-agentic-ai' AND NEW.status='ACTIVE' THEN
  UPDATE public.events ev SET registration_start_time=NEW.reg_opens_at,registration_end_time=NEW.reg_closes_at,
    registration_state=CASE WHEN ev.registration_state='SCHEDULED' THEN 'OPEN' ELSE ev.registration_state END,updated_at=now()
  FROM public.hackathon_campuses c
  WHERE c.edition_id=NEW.id AND c.event_id=ev.id AND ev.fest_id=NEW.fest_id AND ev.deleted_at IS NULL
    AND c.code IN ('ru','rishihood','delhi','blr','bangalore','bengaluru','hyd','hyderabad')
    AND (ev.registration_start_time IS DISTINCT FROM NEW.reg_opens_at OR ev.registration_end_time IS DISTINCT FROM NEW.reg_closes_at OR ev.registration_state='SCHEDULED');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tekron_january_publish AFTER UPDATE OF status,reg_opens_at,reg_closes_at ON public.hackathon_editions
FOR EACH ROW EXECUTE FUNCTION public.tekron_january_publish();
UPDATE public.hackathon_editions SET reg_opens_at='2027-01-04 00:00:00+05:30',reg_closes_at='2027-01-11 00:00:00+05:30',updated_at=now()
WHERE slug='nst-tekron-2027-agentic-ai' AND status IN ('DRAFT','ACTIVE');

-- The worker needs only the schedule, the submission state and the timer columns.
GRANT SELECT(id,status,auto_advance,reg_opens_at,reg_closes_at,r1_opens_at,r1_closes_at,r1_eval_opens_at)
 ON public.hackathon_editions TO nst_worker;
CREATE POLICY worker_hack_editions ON public.hackathon_editions FOR SELECT TO nst_worker USING (status='ACTIVE' AND auto_advance);
GRANT SELECT(id,event_id,edition_id,current_phase,hackathon_starts_at,hackathon_ends_at,phase_ends_at),
 UPDATE(current_phase,phase_started_at,phase_ends_at,updated_at) ON public.hackathon_campuses TO nst_worker;
CREATE POLICY worker_hack_campuses ON public.hackathon_campuses FOR SELECT TO nst_worker
 USING (EXISTS(SELECT e.id FROM public.hackathon_editions e WHERE e.id=edition_id));
CREATE POLICY worker_hack_timers ON public.hackathon_campuses FOR UPDATE TO nst_worker
 USING (EXISTS(SELECT e.id FROM public.hackathon_editions e WHERE e.id=edition_id));
GRANT SELECT(campus_id,round,status,late_allowed_until,locked_at), UPDATE(status,locked_at,updated_at) ON public.hackathon_submissions TO nst_worker;
CREATE POLICY worker_hack_submissions ON public.hackathon_submissions FOR SELECT TO nst_worker
 USING (EXISTS(SELECT c.id FROM public.hackathon_campuses c WHERE c.id=campus_id));
CREATE POLICY worker_hack_locks ON public.hackathon_submissions FOR UPDATE TO nst_worker
 USING (status='SUBMITTED' AND EXISTS(SELECT c.id FROM public.hackathon_campuses c WHERE c.id=campus_id))
 WITH CHECK (status='LOCKED' AND EXISTS(SELECT c.id FROM public.hackathon_campuses c WHERE c.id=campus_id));
GRANT UPDATE(registration_start_time,registration_end_time,registration_state,updated_at) ON public.events TO nst_worker;
CREATE POLICY worker_hack_schedule ON public.events FOR UPDATE TO nst_worker
 USING (EXISTS(SELECT c.id FROM public.hackathon_campuses c WHERE c.event_id=events.id));
