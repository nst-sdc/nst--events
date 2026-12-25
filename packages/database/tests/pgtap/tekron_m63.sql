BEGIN;
SELECT plan(36);
-- Each remaining worker definer must serve RLS or an explicit worker job.
SELECT is_empty($$
  SELECT p.oid::regprocedure FROM pg_proc p
  WHERE p.pronamespace='public'::regnamespace AND p.prosecdef
    AND has_function_privilege('nst_worker', p.oid, 'EXECUTE')
    AND p.proname NOT IN ('tekron_queue_clock_notices','tekron_notice_current',
                          'tekron_increment_event_registration_count','claim_tekron_jobs',
                          'bind_tekron_job','finish_tekron_job',
                          'tekron_cleanup_expired_payment_reservations')
    AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid='pg_policy'::regclass
                    AND d.refclassid='pg_proc'::regclass AND d.refobjid=p.oid)
    AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass
                    AND d.objid=p.oid AND d.deptype='e')
$$,'only policy dependencies and worker jobs');
SELECT is((SELECT proconfig FROM pg_proc WHERE oid='is_published_result_winner(uuid)'::regprocedure),
          ARRAY['search_path=pg_catalog, pg_temp'],'fixed winner search path');
INSERT INTO users(id,google_sub,email,full_name)
VALUES ('63000000-0000-4000-8000-000000000001','m63-test','m63@example.invalid','Synthetic Reporter');
INSERT INTO projects(id,owner_id,title,slug,tagline,description,category,cover_image_url,visibility)
VALUES ('63000000-0000-4000-8000-000000000002','63000000-0000-4000-8000-000000000001',
        'Test project','m63-test','Test','Test','Test','https://example.invalid/test','PUBLISHED'),
       ('63000000-0000-4000-8000-000000000003','63000000-0000-4000-8000-000000000001',
        'Direct project','m63-direct','Test','Test','Test','https://example.invalid/test','PUBLISHED');

SET LOCAL ROLE nst_worker;
SELECT lives_ok('SELECT email, full_name FROM users WHERE deleted_at IS NULL', 'email recipients');
SELECT lives_ok('SELECT ticket_code, team_id, user_id FROM event_registrations WHERE false', 'ticket email');
SELECT throws_ok('SELECT ticket_secret FROM event_registrations LIMIT 0','42501',NULL,'no signing secret');
SELECT throws_ok(format('SELECT %I FROM users LIMIT 0',col),'42501',NULL,'no '||col)
FROM unnest(ARRAY['google_sub','global_role','security_version']) col;
SELECT throws_ok('UPDATE payments SET amount_paise=1 WHERE false','42501',NULL,'no price edits');
SELECT throws_ok('UPDATE event_registrations SET user_id=NULL WHERE false','42501',NULL,'no owner edits');
SELECT lives_ok('UPDATE payments SET refund_error=NULL, gateway_refund_id=NULL, updated_at=now(), status=status WHERE false','refund fields');
SELECT lives_ok('UPDATE event_registrations SET hold_expires_at=NULL, waitlist_position=NULL, registration_status=registration_status WHERE false','waitlist fields');
SELECT throws_ok('SELECT submit_project_report(NULL,NULL,NULL,NULL)','42501','permission denied for function submit_project_report','worker report denied');
SELECT throws_ok('SELECT review_flagged_attendance(NULL)','42501',NULL,'no review');
SELECT throws_ok(format('SELECT %I(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL)',fn),'42501',NULL,fn)
FROM unnest(ARRAY['mark_attendance','mark_attendance_v5']) fn;
SELECT throws_ok('SELECT lookup_refresh_token(NULL)','42501',NULL,'no token lookup');
SELECT throws_ok('SELECT user_id FROM consumed_sse_tickets LIMIT 0','42501',NULL,'no SSE identities');
SELECT lives_ok('DELETE FROM consumed_sse_tickets WHERE expires_at < now() AND false','expiry cleanup');

SET LOCAL ROLE nst_app;
SET LOCAL app.user_id='63000000-0000-4000-8000-000000000001';
SELECT lives_ok($$SELECT submit_project_report('63000000-0000-4000-8000-000000000002',current_user_id(),'SPAM',NULL)$$,'own report');
SELECT throws_ok($$SELECT submit_project_report(NULL,gen_random_uuid(),'SPAM',NULL)$$,'42501','Reporter must match current user','identity mismatch');
SELECT throws_ok($$INSERT INTO project_reports(project_id,reporter_id,reason)
VALUES ('63000000-0000-4000-8000-000000000002',gen_random_uuid(),'SPAM')$$,'42501',NULL,'direct mismatch');
SELECT lives_ok($$INSERT INTO project_reports(project_id,reporter_id,reason)
VALUES ('63000000-0000-4000-8000-000000000003',current_user_id(),'SPAM')$$,'direct own report');
SELECT lives_ok('SELECT is_published_result_winner(current_user_id())','winner helper');
SELECT ok(has_function_privilege(current_user,oid,'EXECUTE'),proname::text)
FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('mark_attendance','mark_attendance_v5','review_flagged_attendance');
SELECT lives_ok('INSERT INTO consumed_sse_tickets(jti,user_id,expires_at) VALUES(gen_random_uuid(),current_user_id(),now()) ON CONFLICT (jti) DO NOTHING','consume ticket');
SELECT throws_ok('DELETE FROM consumed_sse_tickets WHERE false','42501',NULL,'cannot reset ticket');
SELECT lives_ok('SELECT 1 FROM academic_batches,academic_programs,event_audience_batches LIMIT 0','shared lookups');
SELECT throws_ok(format('DELETE FROM %I WHERE false',tbl),'42501',NULL,'no delete '||tbl)
FROM unnest(ARRAY['academic_programs','academic_batches']) tbl;
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.event_audience_batches'::regclass),'event_audience_batches RLS enabled');
SET LOCAL app.user_id='';
SELECT throws_ok($$SELECT submit_project_report(NULL,NULL,'SPAM',NULL)$$,'42501','Reporter must match current user','missing identity');
SELECT throws_ok('UPDATE event_audience_batches SET event_id=NULL WHERE false','42501',NULL,'no audience edits');
SELECT throws_ok('SELECT user_id FROM consumed_sse_tickets LIMIT 0','42501',NULL,'app cannot list SSE users');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
