BEGIN;

-- The transaction setting selects a claim. The queue supplies its actual targets.
CREATE FUNCTION public.worker_target(job_kind text, field_name text) RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
 SELECT payload->>field_name FROM public.jobs
 WHERE id = CASE WHEN current_setting('app.worker_claim',true) LIKE '%/%'
                  AND current_setting('app.worker_claim',true) NOT LIKE 'form/%'
             THEN split_part(current_setting('app.worker_claim',true),'/',1)::uuid END
 AND attempts::text = split_part(current_setting('app.worker_claim',true),'/',2)
 AND status='RUNNING' AND kind=job_kind
$$;
REVOKE EXECUTE ON FUNCTION public.worker_target(text,text) FROM PUBLIC, nst_app;
GRANT EXECUTE ON FUNCTION public.worker_target(text,text) TO nst_worker;

REVOKE UPDATE ON public.jobs FROM nst_worker;
GRANT UPDATE(status,attempts,locked_at,updated_at,run_at,last_error) ON public.jobs TO nst_worker;
ALTER POLICY jobs_worker_insert ON public.jobs WITH CHECK
 (status='PENDING' AND kind IN ('email.send','waitlist.promote'));

-- Restrictive policies also constrain permissive rules shared with application roles.
CREATE POLICY claim_payment_read ON public.payments AS RESTRICTIVE FOR SELECT TO nst_worker USING (
 id::text=(SELECT public.worker_target('payment.refund','paymentId'))
 OR (id::text=(SELECT public.worker_target('email.send','paymentId'))
     AND registration_id::text=(SELECT public.worker_target('email.send','registrationId'))));
CREATE POLICY claim_payment_write ON public.payments AS RESTRICTIVE FOR UPDATE TO nst_worker
 USING (id::text=(SELECT public.worker_target('payment.refund','paymentId')))
 WITH CHECK (id::text=(SELECT public.worker_target('payment.refund','paymentId'))
             AND status IN ('REFUND_PENDING','REFUNDED'));

CREATE POLICY claim_registration_read ON public.event_registrations AS RESTRICTIVE FOR SELECT TO nst_worker USING (
 id::text=(SELECT public.worker_target('email.send','registrationId'))
 OR (deleted_at IS NULL AND (
   (event_id::text=(SELECT public.worker_target('waitlist.promote','eventId'))
    AND registration_status IN ('WAITLISTED','REGISTERED','PENDING_PAYMENT'))
   OR (current_setting('app.worker_claim',true)='expiry' AND hold_expires_at<now()
       AND registration_status IN ('PENDING_PAYMENT','EXPIRED'))
   OR (current_setting('app.worker_claim',true)='form/'||event_id::text
       AND registration_status='REGISTERED' AND public.event_has_released_form(event_id)))));
CREATE POLICY claim_registration_write ON public.event_registrations AS RESTRICTIVE FOR UPDATE TO nst_worker
 USING (deleted_at IS NULL AND (
   (registration_status='WAITLISTED' AND event_id::text=(SELECT public.worker_target('waitlist.promote','eventId')))
   OR (current_setting('app.worker_claim',true)='expiry' AND registration_status='PENDING_PAYMENT' AND hold_expires_at<now())))
 WITH CHECK (deleted_at IS NULL AND (
   (registration_status IN ('REGISTERED','PENDING_PAYMENT') AND event_id::text=(SELECT public.worker_target('waitlist.promote','eventId')))
   OR (current_setting('app.worker_claim',true)='expiry' AND registration_status='EXPIRED' AND hold_expires_at<now())));

-- Avoid a users -> registrations -> users policy cycle. No caller-supplied IDs.
CREATE FUNCTION public.worker_email_recipient() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
 SELECT r.user_id FROM public.event_registrations r
 WHERE r.id = public.worker_target('email.send','registrationId')::uuid
$$;
REVOKE EXECUTE ON FUNCTION public.worker_email_recipient() FROM PUBLIC, nst_app;
GRANT EXECUTE ON FUNCTION public.worker_email_recipient() TO nst_worker;

CREATE POLICY claim_user_read ON public.users AS RESTRICTIVE FOR SELECT TO nst_worker USING (
 id::text IN ((SELECT public.worker_target('email.send','recipientId')),
              (SELECT public.worker_target('email.send','staffUserId')))
 OR id=(SELECT public.worker_email_recipient())
 OR EXISTS (SELECT FROM public.notification_jobs n WHERE n.status='PROCESSING' AND n.payload->>'user_id'=users.id::text));

ALTER TABLE public.consumed_sse_tickets ENABLE ROW LEVEL SECURITY;
-- Only jti has SELECT ACL. ON CONFLICT (jti) checks the SELECT policy.
CREATE POLICY ticket_conflict_key ON public.consumed_sse_tickets FOR SELECT TO nst_app USING (true);
CREATE POLICY consume_ticket ON public.consumed_sse_tickets FOR INSERT TO nst_app WITH CHECK (true);
CREATE POLICY cleanup_ticket ON public.consumed_sse_tickets FOR SELECT TO nst_worker USING (expires_at<=now());
CREATE POLICY delete_expired_ticket ON public.consumed_sse_tickets FOR DELETE TO nst_worker USING (expires_at<=now());

-- Keep worker EXECUTE only for policies on relations it can access.
DO $acl$
DECLARE f regprocedure;
BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='public'::regnamespace
 AND prosecdef AND proname IN ('is_cms_manager','current_user_global_role','is_published_result_winner',
 'is_fest_member','is_src','has_club_role','is_published_project_participant','is_active_club_member',
 'is_dept_staff','is_fest_staff_global_reader','can_see_user_as_organizer','can_checkin',
 'is_event_results_publicly_visible','is_event_results_manager')
 LOOP
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nst_app',f);
  IF EXISTS (SELECT FROM pg_depend d JOIN pg_policy p ON p.oid=d.objid
   WHERE d.classid='pg_policy'::regclass AND d.refclassid='pg_proc'::regclass AND d.refobjid=f
   AND (0=ANY(p.polroles) OR 'nst_worker'::regrole=ANY(p.polroles))
   AND has_any_column_privilege('nst_worker',p.polrelid,'SELECT,INSERT,UPDATE'))
  THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nst_worker',f);
  END IF;
  EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC',f);
 END LOOP;
END
$acl$;
COMMIT;
