BEGIN;
SELECT plan(27);
INSERT INTO users(id,google_sub,email,full_name,global_role)
VALUES ('64000000-0000-4000-8000-000000000001','m64','m64@example.invalid','Synthetic','PLATFORM_ADMIN');
INSERT INTO fests(id,slug,name,starts_at,ends_at,venue,status)
VALUES ('64000000-0000-4000-8000-000000000002','m64','Scope',now(),now()+interval '5 days','Test','PUBLISHED');
INSERT INTO events(id,fest_id,slug,title,start_time,end_time,state,visibility,event_type,fest_visibility,registration_state,created_by)
SELECT ('64000000-0000-4000-8000-00000000001'||n)::uuid,'64000000-0000-4000-8000-000000000002',
 'm64-'||n,'Synthetic',now()+interval '1 day',now()+interval '2 days','PUBLISHED','PUBLIC','COMPETITION','PUBLISHED','OPEN','64000000-0000-4000-8000-000000000001'
FROM generate_series(1,2) n;
INSERT INTO event_registrations(id,event_id,user_id,registration_status,waitlist_position,ticket_code)
SELECT ('64000000-0000-4000-8000-00000000002'||n)::uuid,('64000000-0000-4000-8000-00000000001'||n)::uuid,
 '64000000-0000-4000-8000-000000000001','WAITLISTED',1,'M64TEST'||n FROM generate_series(1,2) n;
INSERT INTO payments(id,registration_id,gateway,gateway_order_id,gateway_payment_id,amount_paise,is_test,status,idempotency_key)
SELECT ('64000000-0000-4000-8000-00000000003'||n)::uuid,('64000000-0000-4000-8000-00000000002'||n)::uuid,
 'fake','m64order'||n,'m64pay'||n,100,true,'REFUND_PENDING','m64key'||n FROM generate_series(1,2) n;
INSERT INTO jobs(id,kind,payload,status,attempts,locked_at,lease_token) VALUES
 ('64000000-0000-4000-8000-000000000041','payment.refund','{"paymentId":"64000000-0000-4000-8000-000000000031"}','RUNNING',2,now(),'64000000-0000-4000-8000-000000000061'),
 ('64000000-0000-4000-8000-000000000042','waitlist.promote','{"eventId":"64000000-0000-4000-8000-000000000011"}','RUNNING',1,now(),'64000000-0000-4000-8000-000000000062');
SELECT is(count(*)::int,14,'all shared helpers app-only or app plus policy worker')
FROM pg_proc p WHERE pronamespace='public'::regnamespace AND prosecdef
 AND proname IN ('is_cms_manager','current_user_global_role','is_published_result_winner',
 'is_fest_member','is_src','has_club_role','is_published_project_participant','is_active_club_member',
 'is_dept_staff','is_fest_staff_global_reader','can_see_user_as_organizer','can_checkin',
 'is_event_results_publicly_visible','is_event_results_manager')
 AND has_function_privilege('nst_app',p.oid,'EXECUTE')
 AND NOT EXISTS (SELECT FROM aclexplode(coalesce(proacl,acldefault('f',proowner))) WHERE grantee=0 AND privilege_type='EXECUTE');
SELECT is(count(*)::int,7,'seven shared helpers retained for worker policies')
FROM pg_proc p WHERE pronamespace='public'::regnamespace AND prosecdef
 AND proname IN ('is_cms_manager','current_user_global_role','is_published_result_winner',
 'is_fest_member','is_src','has_club_role','is_published_project_participant','is_active_club_member',
 'is_dept_staff','is_fest_staff_global_reader','can_see_user_as_organizer','can_checkin',
 'is_event_results_publicly_visible','is_event_results_manager')
 AND has_function_privilege('nst_worker',p.oid,'EXECUTE');
SET LOCAL ROLE nst_app;
INSERT INTO consumed_sse_tickets(jti,user_id,expires_at)
SELECT gen_random_uuid(),'64000000-0000-4000-8000-000000000001',now()+n*interval '1 hour' FROM (VALUES(-1),(1)) v(n)
ON CONFLICT(jti) DO NOTHING;
SET LOCAL app.user_id='64000000-0000-4000-8000-000000000001';
SELECT lives_ok($$INSERT INTO academic_programs(id,name,code) VALUES ('64000000-0000-4000-8000-000000000051','Synthetic','M64')$$,'admin program insert');
SELECT lives_ok($$INSERT INTO academic_batches(id,program_id,admission_year,graduation_year)
VALUES ('64000000-0000-4000-8000-000000000052','64000000-0000-4000-8000-000000000051',2025,2029)$$,'admin batch insert');
RESET app.user_id;
SELECT throws_ok('INSERT INTO event_audience_batches DEFAULT VALUES','42501',NULL,'app cannot create audience rules');
SET LOCAL ROLE nst_worker;
SELECT throws_ok(format('SELECT 1 FROM %I LIMIT 0',tbl),'42501',NULL,'worker denied '||tbl)
FROM unnest(ARRAY['academic_programs','academic_batches','event_audience_batches']) tbl;
SELECT throws_ok('SELECT can_checkin(NULL)','42501',NULL,'unneeded helper denied');
SELECT is((SELECT count(*) FROM consumed_sse_tickets WHERE expires_at>now()),0::bigint,'active tickets hidden');
SELECT results_eq($$DELETE FROM consumed_sse_tickets WHERE expires_at IN (now()-interval '1 hour',now()+interval '1 hour') RETURNING expires_at$$,
 $$SELECT now()-interval '1 hour'$$,'only expired ticket deleted');
SET LOCAL app.user_id='64000000-0000-4000-8000-000000000001';
SET LOCAL app.global_role='PLATFORM_ADMIN';
SET LOCAL app.worker_claim='64000000-0000-4000-8000-000000000041/1';
SELECT is_empty('SELECT id FROM payments','stale attempt cannot read payments');
SET LOCAL app.worker_claim='64000000-0000-4000-8000-000000000041/2';
SELECT is_empty('SELECT id FROM payments','job ID and current attempt alone are insufficient');
SELECT throws_ok('SELECT lease_token FROM jobs LIMIT 0','42501',NULL,'worker cannot read tokens');
SELECT throws_ok('UPDATE jobs SET locked_at=now() WHERE false','42501',NULL,'worker cannot refresh another claim');
SELECT public.bind_tekron_job('64000000-0000-4000-8000-000000000041',2,'64000000-0000-4000-8000-000000000061');
SELECT results_eq('UPDATE payments SET updated_at=now() RETURNING id',
 $$SELECT '64000000-0000-4000-8000-000000000031'::uuid$$,'only claimed refund updated');
SELECT is_empty('SELECT id FROM event_registrations','refund cannot read registrations');
SET LOCAL app.worker_claim='64000000-0000-4000-8000-000000000042/1';
SELECT is_empty('SELECT id FROM event_registrations','refund token cannot bind waitlist');
SELECT public.bind_tekron_job('64000000-0000-4000-8000-000000000042',1,'64000000-0000-4000-8000-000000000062');
SELECT is_empty('SELECT id FROM payments','waitlist cannot read payments');
SELECT results_eq('SELECT id FROM event_registrations',
 $$SELECT '64000000-0000-4000-8000-000000000021'::uuid$$,'only selected event visible');
SELECT results_eq($$UPDATE event_registrations SET registration_status='REGISTERED',waitlist_position=NULL RETURNING id$$,
 $$SELECT '64000000-0000-4000-8000-000000000021'::uuid$$,'only selected event promoted');
SELECT throws_ok($$INSERT INTO jobs(kind,payload) VALUES ('waitlist.promote','{"eventId":"64000000-0000-4000-8000-000000000012"}')$$,'42501',NULL,'no cross-event continuations');
SELECT public.tekron_increment_event_registration_count('64000000-0000-4000-8000-000000000012');
SELECT public.finish_tekron_job('DONE','');
SELECT is_empty('SELECT id FROM event_registrations','completed lease no longer selects rows');
SELECT throws_ok($$UPDATE jobs SET payload='{}' WHERE false$$,'42501',NULL,'worker cannot rewrite targets');
SELECT throws_ok($$INSERT INTO jobs(kind,payload) VALUES ('payment.refund','{}')$$,'42501',NULL,'worker cannot enqueue refunds');
RESET ROLE;
SELECT is((SELECT registration_count FROM events WHERE id='64000000-0000-4000-8000-000000000012'),0,'other event counter unchanged');
SELECT is((SELECT count(*) FROM consumed_sse_tickets WHERE user_id='64000000-0000-4000-8000-000000000001'),1::bigint,'active ticket survives cleanup');
SELECT * FROM finish();
ROLLBACK;
