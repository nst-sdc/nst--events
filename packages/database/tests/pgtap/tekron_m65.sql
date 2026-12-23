BEGIN;
SELECT plan(17);

-- This transaction rolls the claim batch back, including any other due fixtures.
INSERT INTO public.jobs(id,kind,payload,status,run_at,locked_at,attempts,lease_token)
VALUES ('65000000-0000-4000-8000-000000000001','email.send',
 '{"recipientId":"65000000-0000-4000-8000-000000000002"}',
 'RUNNING','-infinity',now()-interval '6 minutes',1,'65000000-0000-4000-8000-000000000003');

SET LOCAL ROLE nst_worker;
SELECT throws_ok($$SELECT public.bind_tekron_job('65000000-0000-4000-8000-000000000001',1,
 '65000000-0000-4000-8000-000000000003')$$,'42501',NULL,'expired even before reclaim');
SELECT attempts,lease_token AS fresh FROM public.claim_tekron_jobs()
WHERE id='65000000-0000-4000-8000-000000000001' \gset
SELECT is(:attempts,2,'recovery increments attempt');
SELECT ok(:'fresh'::uuid <> '65000000-0000-4000-8000-000000000003','recovery rotates token');
SELECT is_empty($$SELECT id FROM public.claim_tekron_jobs()
 WHERE id='65000000-0000-4000-8000-000000000001'$$,'live claim cannot be claimed twice');
SELECT throws_ok($$SELECT public.bind_tekron_job('65000000-0000-4000-8000-000000000001',2,
 '65000000-0000-4000-8000-000000000003')$$,'42501',NULL,'old token cannot use new attempt');
SELECT public.bind_tekron_job('65000000-0000-4000-8000-000000000001',2,:'fresh');
SELECT is(public.worker_target('email.send','recipientId'),'65000000-0000-4000-8000-000000000002','email recipient bound');
SELECT is(public.worker_target('payment.refund','paymentId'),NULL,'email cannot target a refund');
SELECT public.finish_tekron_job('DONE','');
SELECT throws_ok($$SELECT public.finish_tekron_job('DONE','')$$,'42501',NULL,'duplicate completion denied');
SELECT throws_ok(format('UPDATE public.%I SET id=id WHERE false',tbl),'42501',NULL,'worker update denied on '||tbl)
FROM unnest(ARRAY['academic_programs','academic_batches','event_audience_batches']) tbl;

SET LOCAL ROLE nst_app;
SELECT throws_ok('SELECT public.claim_tekron_jobs()','42501',NULL,'application cannot claim');
SELECT throws_ok('SELECT public.bind_tekron_job(NULL,NULL,NULL)','42501',NULL,'application cannot bind');
SELECT throws_ok($$SELECT public.finish_tekron_job('DONE','')$$,'42501',NULL,'application cannot finish');
SELECT lives_ok('UPDATE public.academic_programs SET name=name WHERE false','program maintenance allowed');
SELECT lives_ok('UPDATE public.academic_batches SET admission_year=admission_year WHERE false','batch maintenance allowed');
SELECT throws_ok('UPDATE public.event_audience_batches SET batch_id=batch_id WHERE false','42501',NULL,'audience read only');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
