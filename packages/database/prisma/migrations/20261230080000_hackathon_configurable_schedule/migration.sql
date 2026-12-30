BEGIN;
DROP TRIGGER tekron_january_window ON public.hackathon_editions;
DROP FUNCTION public.tekron_january_window();
DROP TRIGGER tekron_january_publish ON public.hackathon_editions;
DROP FUNCTION public.tekron_january_publish();

-- Only discard the previous campaign defaults on unpublished drafts.
-- Live editions and independently configured deadlines require organiser review.
UPDATE public.hackathon_editions
SET reg_opens_at=NULL, reg_closes_at=NULL,
    r1_opens_at=NULLIF(r1_opens_at, '2027-01-11 00:00+05:30'),
    r1_closes_at=NULLIF(r1_closes_at, '2027-01-14 00:00+05:30'),
    r1_eval_opens_at=NULLIF(r1_eval_opens_at, '2027-01-14 00:00+05:30'),
    logistics_cutoff_at=NULLIF(logistics_cutoff_at, '2027-01-24 00:00+05:30'),
    updated_at=now()
WHERE slug='nst-tekron-2027-agentic-ai' AND status='DRAFT'
  AND reg_opens_at='2027-01-04 00:00+05:30' AND reg_closes_at='2027-01-11 00:00+05:30';

CREATE FUNCTION public.tekron_publish_registration() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.slug='nst-tekron-2027-agentic-ai' AND NEW.status='ACTIVE' AND NEW.reg_opens_at < NEW.reg_closes_at THEN
  UPDATE public.events ev SET registration_start_time=NEW.reg_opens_at,registration_end_time=NEW.reg_closes_at,
    registration_state=CASE WHEN ev.registration_state='SCHEDULED' AND now()>=NEW.reg_opens_at AND now()<NEW.reg_closes_at THEN 'OPEN' WHEN ev.registration_state='OPEN' AND now()<NEW.reg_opens_at THEN 'SCHEDULED' ELSE ev.registration_state END,updated_at=now()
  FROM public.hackathon_campuses c
  WHERE c.edition_id=NEW.id AND c.event_id=ev.id AND ev.fest_id=NEW.fest_id AND ev.deleted_at IS NULL
    AND c.code IN ('ru','rishihood','delhi','blr','bangalore','bengaluru','hyd','hyderabad')
    AND (ev.registration_start_time IS DISTINCT FROM NEW.reg_opens_at OR ev.registration_end_time IS DISTINCT FROM NEW.reg_closes_at OR ev.registration_state='SCHEDULED');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tekron_publish_registration AFTER UPDATE OF status,reg_opens_at,reg_closes_at ON public.hackathon_editions
FOR EACH ROW EXECUTE FUNCTION public.tekron_publish_registration();
COMMIT;
