BEGIN;
-- Registration dates belong to the edition. Include Pune when staff publish or
-- reschedule the four linked campus events. Keep existing registrations intact.
CREATE OR REPLACE FUNCTION public.tekron_publish_registration() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.slug='nst-tekron-2027-agentic-ai' AND NEW.status='ACTIVE' AND NEW.reg_opens_at < NEW.reg_closes_at THEN
  UPDATE public.events ev SET registration_start_time=NEW.reg_opens_at,registration_end_time=NEW.reg_closes_at,
    registration_state=CASE WHEN ev.registration_state='SCHEDULED' AND now()>=NEW.reg_opens_at AND now()<NEW.reg_closes_at THEN 'OPEN' WHEN ev.registration_state='OPEN' AND now()<NEW.reg_opens_at THEN 'SCHEDULED' ELSE ev.registration_state END,updated_at=now()
  FROM public.hackathon_campuses c
  WHERE c.edition_id=NEW.id AND c.event_id=ev.id AND ev.fest_id=NEW.fest_id AND ev.deleted_at IS NULL
    AND c.code IN ('ru','rishihood','delhi','pune','blr','bangalore','bengaluru','hyd','hyderabad')
    AND (ev.registration_start_time IS DISTINCT FROM NEW.reg_opens_at OR ev.registration_end_time IS DISTINCT FROM NEW.reg_closes_at OR ev.registration_state='SCHEDULED');
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tekron_publish_registration() FROM PUBLIC;
COMMIT;
