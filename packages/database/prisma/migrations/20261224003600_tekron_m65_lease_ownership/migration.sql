BEGIN;

-- The queue issues a fresh, private bearer token for each attempt. Neither
-- runtime role can read it from jobs, set it on enqueue or edit the lease.
ALTER TABLE public.jobs ADD COLUMN lease_token uuid;
REVOKE SELECT, INSERT, UPDATE ON public.jobs FROM nst_worker;
REVOKE UPDATE (status,attempts,locked_at,updated_at,run_at,last_error) ON public.jobs FROM nst_worker;
REVOKE INSERT ON public.jobs FROM nst_app;
GRANT INSERT (kind,payload,run_at) ON public.jobs TO nst_app, nst_worker;
GRANT SELECT (kind,payload,status) ON public.jobs TO nst_worker;

CREATE FUNCTION public.claim_tekron_jobs()
RETURNS TABLE(id uuid, kind text, payload jsonb, attempts integer, lease_token uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE public.jobs j SET status='FAILED', locked_at=NULL, lease_token=NULL,
    last_error=coalesce(j.last_error,'worker lease expired on final attempt'), updated_at=now()
  WHERE j.status='RUNNING' AND j.attempts>=5
    AND coalesce(j.locked_at,j.updated_at) <= now()-interval '5 minutes';

  RETURN QUERY
  WITH due AS (
    SELECT q.id FROM public.jobs q
    WHERE q.attempts<5 AND (
      (q.status='PENDING' AND q.run_at<=now()) OR
      (q.status='RUNNING' AND coalesce(q.locked_at,q.updated_at)<=now()-interval '5 minutes'))
    ORDER BY q.run_at, q.id LIMIT 20 FOR UPDATE SKIP LOCKED
  )
  UPDATE public.jobs j SET status='RUNNING', attempts=j.attempts+1,
    lease_token=gen_random_uuid(), locked_at=clock_timestamp(), updated_at=now()
  FROM due WHERE j.id=due.id
  RETURNING j.id,j.kind,j.payload,j.attempts,j.lease_token;
END
$$;

-- Lock through the scoped transaction only. Provider I/O occurs outside it.
CREATE FUNCTION public.bind_tekron_job(job_id uuid, attempt integer, token uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  started timestamptz;
BEGIN
  SELECT j.locked_at INTO started FROM public.jobs j
  WHERE j.id=job_id AND j.attempts=attempt AND j.status='RUNNING'
    AND j.lease_token=token FOR UPDATE;
  IF started IS NULL OR started <= clock_timestamp()-interval '5 minutes' THEN
    RAISE EXCEPTION 'Invalid or expired worker lease' USING ERRCODE='42501';
  END IF;
  PERFORM set_config('app.worker_claim', job_id::text || '/' || attempt::text, true);
  PERFORM set_config('app.worker_token', token::text, true);
END
$$;

-- A caller-supplied setting is only a selector. Check all ownership fields
-- against the authoritative queue on each statement, including after expiry.
CREATE OR REPLACE FUNCTION public.worker_target(job_kind text, field_name text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT j.payload->>field_name FROM public.jobs j
  WHERE j.id=CASE WHEN current_setting('app.worker_claim',true) ~ '^[0-9a-f-]{36}/[0-9]+$'
                  THEN split_part(current_setting('app.worker_claim',true),'/',1)::uuid END
    AND j.attempts::text=split_part(current_setting('app.worker_claim',true),'/',2)
    AND j.lease_token::text=current_setting('app.worker_token',true)
    AND j.locked_at>statement_timestamp()-interval '5 minutes'
    AND j.status='RUNNING' AND j.kind=job_kind
$$;

CREATE FUNCTION public.finish_tekron_job(next_state text, detail text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF next_state IS NULL OR next_state NOT IN ('DONE','PENDING','FAILED') THEN
    RAISE EXCEPTION 'Invalid worker transition' USING ERRCODE='22023';
  END IF;
  UPDATE public.jobs j SET
    status=CASE WHEN next_state='PENDING' AND j.attempts>=5 THEN 'FAILED'::public."JobStatus"
                ELSE next_state::public."JobStatus" END,
    run_at=CASE WHEN next_state='PENDING' THEN now()+make_interval(secs=>30*(1 << greatest(j.attempts-1,0)))
                ELSE j.run_at END,
    locked_at=NULL,lease_token=NULL,updated_at=now(),
    last_error=CASE WHEN next_state<>'DONE' THEN detail END
  WHERE j.id=nullif(split_part(current_setting('app.worker_claim',true),'/',1),'')::uuid
    AND j.attempts::text=split_part(current_setting('app.worker_claim',true),'/',2)
    AND j.lease_token::text=current_setting('app.worker_token',true)
    AND j.status='RUNNING' AND j.locked_at>clock_timestamp()-interval '5 minutes';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired worker lease' USING ERRCODE='42501';
  END IF;
END
$$;

REVOKE EXECUTE ON FUNCTION public.claim_tekron_jobs(), public.bind_tekron_job(uuid,integer,uuid),
  public.finish_tekron_job(text,text), public.worker_target(text,text) FROM PUBLIC,nst_app;
GRANT EXECUTE ON FUNCTION public.claim_tekron_jobs(), public.bind_tekron_job(uuid,integer,uuid),
  public.finish_tekron_job(text,text), public.worker_target(text,text) TO nst_worker;

-- The only direct queue lookup is duplicate suppression for promotion batches.
ALTER POLICY jobs_worker_select ON public.jobs USING (
  status='PENDING' AND kind='waitlist.promote'
  AND payload->>'eventId'=public.worker_target('waitlist.promote','eventId'));
DROP POLICY jobs_worker_update ON public.jobs;

-- Follow-up work must refer to the triggering registration or payment.
ALTER POLICY jobs_worker_insert ON public.jobs WITH CHECK (
  status='PENDING' AND (
    (kind='waitlist.promote' AND (
      payload->>'eventId'=public.worker_target('waitlist.promote','eventId')
      OR (current_setting('app.worker_claim',true)='expiry' AND EXISTS (
        SELECT FROM public.event_registrations r WHERE r.event_id::text=jobs.payload->>'eventId'
          AND r.registration_status='EXPIRED' AND r.hold_expires_at<now()))))
    OR (kind='email.send' AND NOT (payload ?| ARRAY['recipientId','staffUserId']) AND (
      (payload->>'category'='WAITLIST_PROMOTED' AND NOT (payload ? 'paymentId')
       AND payload->>'eventId'=public.worker_target('waitlist.promote','eventId')
       AND EXISTS (SELECT FROM public.event_registrations r WHERE r.id::text=jobs.payload->>'registrationId'
         AND r.event_id::text=jobs.payload->>'eventId' AND r.registration_status IN ('REGISTERED','PENDING_PAYMENT')))
      OR (payload->>'category'='CANCELLATION_REFUND'
       AND payload->>'paymentId'=public.worker_target('payment.refund','paymentId')
       AND EXISTS (SELECT FROM public.payments p WHERE p.id::text=jobs.payload->>'paymentId'
         AND p.registration_id::text=jobs.payload->>'registrationId'))))
  ));

CREATE OR REPLACE FUNCTION public.tekron_increment_event_registration_count(p_event_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE public.events SET registration_count=registration_count+1
  WHERE id=p_event_id AND fest_id IS NOT NULL AND deleted_at IS NULL
    AND p_event_id::text=public.worker_target('waitlist.promote','eventId')
$$;

COMMIT;
