BEGIN;
-- Sync registration state only on a real date change, even for SRC without event write access.
CREATE OR REPLACE FUNCTION public.tekron_publish_registration() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
 IF NEW.slug='nst-tekron-2027-agentic-ai' AND NEW.status='ACTIVE' AND NEW.reg_opens_at < NEW.reg_closes_at THEN
  UPDATE public.events ev SET registration_start_time=NEW.reg_opens_at,registration_end_time=NEW.reg_closes_at,
    registration_state=CASE
      WHEN OLD.status='ACTIVE' AND (NEW.reg_opens_at IS DISTINCT FROM OLD.reg_opens_at OR NEW.reg_closes_at IS DISTINCT FROM OLD.reg_closes_at)
        THEN CASE WHEN now()>=NEW.reg_closes_at THEN 'CLOSED'::public."TekronRegState"
                  WHEN now()<NEW.reg_opens_at THEN 'SCHEDULED'::public."TekronRegState"
                  ELSE 'OPEN'::public."TekronRegState" END
      WHEN ev.registration_state='SCHEDULED' AND now()>=NEW.reg_opens_at AND now()<NEW.reg_closes_at THEN 'OPEN' WHEN ev.registration_state='OPEN' AND now()<NEW.reg_opens_at THEN 'SCHEDULED' ELSE ev.registration_state END,updated_at=now()
  FROM public.hackathon_campuses c
  WHERE c.edition_id=NEW.id AND c.event_id=ev.id AND ev.fest_id=NEW.fest_id AND ev.deleted_at IS NULL
    AND c.code IN ('ru','rishihood','delhi','pune','blr','bangalore','bengaluru','hyd','hyderabad')
    AND (ev.registration_start_time IS DISTINCT FROM NEW.reg_opens_at OR ev.registration_end_time IS DISTINCT FROM NEW.reg_closes_at OR ev.registration_state='SCHEDULED');
 END IF;
 RETURN NEW;
END $$;

-- Team leaders can count occupied places without reading other teams.
CREATE FUNCTION public.hackathon_problem_usage(cid uuid, pid uuid, tid uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT count(*)::int FROM public.hackathon_team_meta m
 WHERE m.campus_id=cid AND m.problem_statement_id=pid AND m.team_id<>tid
 AND EXISTS(SELECT FROM public.teams t JOIN public.hackathon_campuses c ON c.event_id=t.event_id
   WHERE c.id=cid AND t.id=tid AND public.is_team_member(tid,public.current_user_id()))
$$;
REVOKE ALL ON FUNCTION public.hackathon_problem_usage(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hackathon_problem_usage(uuid,uuid,uuid) TO nst_app;
COMMIT;
