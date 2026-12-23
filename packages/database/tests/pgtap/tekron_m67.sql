BEGIN;
SELECT plan(5);
SELECT ok(NOT has_function_privilege('public','public.require_club_session_guard()','EXECUTE'),
          'no PUBLIC grant on rollout check');
SELECT ok(NOT has_function_privilege('nst_worker','public.require_club_session_guard()','EXECUTE'),
          'worker has no rollout grant');
SET LOCAL ROLE nst_app;
SELECT lives_ok('SELECT public.require_club_session_guard()', 'application accepts guarded schema');
RESET ROLE;
ALTER TABLE public.club_memberships DISABLE TRIGGER club_membership_sessions;
SET LOCAL ROLE nst_app;
SELECT throws_ok('SELECT public.require_club_session_guard()', '55000',
                 'Club session guard unavailable', 'disabled trigger prevents application writes');
RESET ROLE;
ALTER TABLE public.club_memberships ENABLE REPLICA TRIGGER club_membership_sessions;
SET LOCAL ROLE nst_app;
SELECT throws_ok('SELECT public.require_club_session_guard()', '55000',
                 'Club session guard unavailable', 'replica-only trigger fails readiness');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
