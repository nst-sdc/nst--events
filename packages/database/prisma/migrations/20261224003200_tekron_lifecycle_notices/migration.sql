BEGIN;
-- Only this queue producer sets lifecycleKey. Previously queued email is unaffected.
CREATE UNIQUE INDEX jobs_lifecycle_key ON public.jobs ((payload->>'lifecycleKey'))
  WHERE kind='email.send' AND payload ? 'lifecycleKey';

-- Use database time for both the scheduler and the delivery predicate.
CREATE FUNCTION public.tekron_clock_notice(starts timestamptz, ends timestamptz, instant timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE
   WHEN instant>=starts-interval '1 hour' AND instant<starts-interval '5 minutes' THEN 'EVENT_REMINDER'
   WHEN instant>=starts AND instant<least(ends,starts+interval '10 minutes') THEN 'EVENT_STARTING'
 END
$$;

CREATE FUNCTION public.tekron_queue_clock_notices() RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH candidates AS (
   SELECT e.id ev,r.id reg,e.start_time at_time,
          public.tekron_clock_notice(e.start_time,e.end_time,now()) category
   FROM public.events e JOIN public.fests f ON f.id=e.fest_id
   JOIN public.event_registrations r ON r.event_id=e.id AND r.registration_status='REGISTERED'
   WHERE e.start_time BETWEEN now()-interval '10 minutes' AND now()+interval '1 hour'
     AND e.deleted_at IS NULL AND f.status='PUBLISHED' AND e.fest_visibility='PUBLISHED'
     AND e.state='PUBLISHED' AND r.deleted_at IS NULL AND r.checked_in_at IS NULL
 ), keyed AS (
   SELECT *,category||':'||reg||':'||extract(epoch FROM at_time) AS key FROM candidates
   WHERE category IS NOT NULL
 ), added AS (
   INSERT INTO public.jobs(kind,payload,run_at)
   SELECT 'email.send',jsonb_build_object('eventId',ev,'registrationId',reg,'category',category,
          'lifecycleKey',key,'idempotencyKey',key,'noticeTime',at_time),now()
   FROM keyed k WHERE NOT EXISTS(SELECT FROM public.jobs j WHERE j.kind='email.send'
       AND j.payload ? 'lifecycleKey' AND j.payload->>'lifecycleKey'=k.key)
   ORDER BY at_time, reg LIMIT 200 ON CONFLICT DO NOTHING RETURNING id
 ) SELECT count(*) FROM added
$$;

-- Immediate notices commit with the business transition. No historical backfill.
CREATE FUNCTION public.tekron_lifecycle_transition() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE ev uuid; source_id uuid; recipient uuid; category text; stamp timestamptz;
BEGIN
  IF TG_TABLE_NAME='fest_results' THEN
    IF NEW.status<>'PUBLISHED' OR NEW.published_at IS NULL THEN RETURN NEW; END IF;
    IF TG_OP='UPDATE' AND OLD.status='PUBLISHED' AND OLD.published_at=NEW.published_at THEN RETURN NEW; END IF;
    ev:=NEW.event_id; source_id:=NEW.id; stamp:=NEW.published_at; category:='RESULTS_PUBLISHED';
  ELSIF TG_TABLE_NAME='certificates' THEN
    IF NEW.revoked_at IS NOT NULL THEN RETURN NEW; END IF;
    IF TG_OP='UPDATE' AND OLD.revoked_at IS NULL AND OLD.issued_at=NEW.issued_at THEN RETURN NEW; END IF;
    ev:=NEW.event_id; source_id:=NEW.id; stamp:=NEW.issued_at; recipient:=NEW.user_id; category:='CERTIFICATE_ISSUED';
  ELSE
    IF NEW.fest_id IS NULL THEN RETURN NEW; END IF;
    ev:=NEW.id; source_id:=NEW.id; stamp:=clock_timestamp();
    IF NEW.fest_visibility='CANCELLED' AND OLD.fest_visibility IS DISTINCT FROM NEW.fest_visibility THEN
      category:='EVENT_CANCELLED';
    ELSIF NEW.fest_visibility='PUBLISHED' AND OLD.location_name IS DISTINCT FROM NEW.location_name
        AND OLD.start_time=NEW.start_time AND OLD.end_time=NEW.end_time THEN
      category:='SCHEDULE_VENUE_CHANGE';
    ELSE RETURN NEW; END IF;
  END IF;
  INSERT INTO public.jobs(kind,payload,run_at)
    SELECT 'email.send',jsonb_build_object('category',category,'eventId',ev,'registrationId',r.id,
      'sourceId',source_id,'noticeTime',stamp,'idempotencyKey',k.key,'lifecycleKey',k.key,
      'newVenue',coalesce(e.location_name,'')),now()
    FROM public.event_registrations r JOIN public.events e ON e.id=r.event_id
    CROSS JOIN LATERAL (SELECT category||':'||source_id||':'||r.id||':'||extract(epoch FROM stamp) AS key) k
    WHERE r.event_id=ev AND e.fest_id IS NOT NULL AND r.deleted_at IS NULL
      AND (recipient IS NULL OR r.user_id=recipient)
      AND (r.registration_status='REGISTERED' OR (category='EVENT_CANCELLED'
           AND r.registration_status IN ('PENDING_PAYMENT','WAITLISTED')))
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END
$$;
CREATE TRIGGER tekron_event_notice AFTER UPDATE OF fest_visibility,location_name ON public.events
 FOR EACH ROW EXECUTE FUNCTION public.tekron_lifecycle_transition();
CREATE TRIGGER tekron_result_notice AFTER INSERT OR UPDATE OF status,published_at ON public.fest_results
 FOR EACH ROW EXECUTE FUNCTION public.tekron_lifecycle_transition();
CREATE TRIGGER tekron_certificate_notice AFTER INSERT OR UPDATE OF issued_at,revoked_at ON public.certificates
 FOR EACH ROW EXECUTE FUNCTION public.tekron_lifecycle_transition();

CREATE FUNCTION public.tekron_notice_current(reg uuid, category text, source_id uuid, stamp timestamptz)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(
  SELECT FROM public.event_registrations r JOIN public.events e ON e.id=r.event_id
  JOIN public.fests f ON f.id=e.fest_id
  WHERE r.id=reg AND e.deleted_at IS NULL AND f.status='PUBLISHED'
    AND r.deleted_at IS NULL AND (
     (category='EVENT_CANCELLED' AND e.id=source_id AND e.fest_visibility='CANCELLED'
       AND r.registration_status IN ('REGISTERED','PENDING_PAYMENT','WAITLISTED'))
     OR (r.registration_status='REGISTERED' AND e.fest_visibility IN ('PUBLISHED','ENDED') AND
      CASE category
       WHEN 'RESULTS_PUBLISHED' THEN EXISTS(SELECT FROM public.fest_results x WHERE x.id=source_id
         AND x.event_id=e.id AND x.status='PUBLISHED' AND x.published_at=stamp)
       WHEN 'CERTIFICATE_ISSUED' THEN EXISTS(SELECT FROM public.certificates x WHERE x.id=source_id
         AND x.event_id=e.id AND x.user_id=r.user_id AND x.revoked_at IS NULL AND x.issued_at=stamp)
       WHEN 'SCHEDULE_VENUE_CHANGE' THEN e.id=source_id AND e.fest_visibility='PUBLISHED'
       ELSE e.fest_visibility='PUBLISHED' AND e.state='PUBLISHED' AND e.start_time=stamp AND r.checked_in_at IS NULL
         AND category=public.tekron_clock_notice(e.start_time,e.end_time,now())
      END)))
$$;
REVOKE ALL ON FUNCTION public.tekron_clock_notice(timestamptz,timestamptz,timestamptz),
 public.tekron_lifecycle_transition(), public.tekron_queue_clock_notices(),
 public.tekron_notice_current(uuid,text,uuid,timestamptz) FROM PUBLIC,nst_app,nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_queue_clock_notices(),
 public.tekron_notice_current(uuid,text,uuid,timestamptz) TO nst_worker;
COMMIT;
