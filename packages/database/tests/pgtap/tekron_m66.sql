BEGIN;
SELECT plan(18);
SELECT ok(NOT has_function_privilege('nst_app','public.apply_club_membership_sessions()','EXECUTE'),
          'app cannot call the trigger directly');
SELECT ok(NOT has_function_privilege('nst_worker','public.apply_club_membership_sessions()','EXECUTE'),
          'worker cannot call the trigger directly');
SELECT ok(NOT has_function_privilege('public','public.apply_club_membership_sessions()','EXECUTE'),
          'PUBLIC has no trigger grant');
SELECT ok(has_function_privilege('nst_app','public.lookup_refresh_token(text)','EXECUTE')
          AND NOT has_function_privilege('nst_worker','public.lookup_refresh_token(text)','EXECUTE')
          AND NOT has_function_privilege('public','public.lookup_refresh_token(text)','EXECUTE'),
          'lookup remains app-only among runtime roles');

INSERT INTO users(id,email,google_sub,full_name,global_role) VALUES
 ('66000000-0000-4000-8000-000000000001','manager66@example.invalid','manager66','Manager','STUDENT'),
 ('66000000-0000-4000-8000-000000000002','member66@example.invalid','member66','Member','STUDENT');
INSERT INTO clubs(id,name) VALUES ('66000000-0000-4000-8000-000000000003','M66 Test Club');
INSERT INTO club_memberships(id,club_id,user_id,role) VALUES
 (gen_random_uuid(),'66000000-0000-4000-8000-000000000003','66000000-0000-4000-8000-000000000001','CLUB_ADMIN'),
 ('66000000-0000-4000-8000-000000000004','66000000-0000-4000-8000-000000000003','66000000-0000-4000-8000-000000000002','MEMBER');
INSERT INTO notification_preferences(id,user_id,push_enabled)
VALUES (gen_random_uuid(),'66000000-0000-4000-8000-000000000002',false);
INSERT INTO refresh_tokens(id,user_id,token_hash,family_id,expires_at)
VALUES (gen_random_uuid(),'66000000-0000-4000-8000-000000000002','m66-fixture',gen_random_uuid(),now()+interval '1 day');

-- Simulate a successful SQL statement that silently skips the token row.
-- The membership change must still fail closed. Everything rolls back.
CREATE FUNCTION pg_temp.m66_skip_token() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RETURN NULL; END;
$$;
CREATE TRIGGER m66_skip_token BEFORE UPDATE OF revoked_at ON refresh_tokens
FOR EACH ROW WHEN (OLD.token_hash='m66-fixture') EXECUTE FUNCTION pg_temp.m66_skip_token();
SET LOCAL ROLE nst_app;
SET LOCAL app.user_id='66000000-0000-4000-8000-000000000001';
SELECT throws_ok($$UPDATE club_memberships SET role='CORE_MEMBER'
 WHERE id='66000000-0000-4000-8000-000000000004'$$,'P0001','Club session invalidation incomplete',
 'skipped token update aborts the role change');
SELECT is(public.current_user_id(),'66000000-0000-4000-8000-000000000001'::uuid,'actor survives failure');
RESET ROLE;
SELECT is((SELECT security_version FROM users WHERE google_sub='member66'),1,'version rolled back');
SELECT is((SELECT role::text FROM club_memberships WHERE id='66000000-0000-4000-8000-000000000004'),'MEMBER','role rolled back');
DROP TRIGGER m66_skip_token ON refresh_tokens;

SET LOCAL ROLE nst_app;
SELECT lives_ok($$UPDATE club_memberships SET role='CORE_MEMBER'
 WHERE id='66000000-0000-4000-8000-000000000004'$$,'club admin retry succeeds');
SELECT is(public.current_user_id(),'66000000-0000-4000-8000-000000000001'::uuid,'actor survives success');
RESET ROLE;
SELECT is((SELECT security_version FROM users WHERE google_sub='member66'),2,'one version increment');
SELECT ok((SELECT revoked_at IS NOT NULL FROM refresh_tokens WHERE token_hash='m66-fixture'),'token revoked');
SELECT is((SELECT security_version FROM users WHERE google_sub='manager66'),1,'actor version unchanged');
SELECT is((SELECT count(*) FROM notifications WHERE user_id='66000000-0000-4000-8000-000000000002'
 AND type='ROLE_CHANGED' AND metadata->'action_payload'->>'role'='CORE_MEMBER'),1::bigint,'one correct notification');
SELECT is_empty($$SELECT FROM notification_jobs WHERE payload->>'user_id'='66000000-0000-4000-8000-000000000002'$$,
 'push preference respected');
-- The existing pgTAP fixture role inherits nst_app.
INSERT INTO refresh_tokens(id,user_id,token_hash,family_id,expires_at)
VALUES (gen_random_uuid(),'66000000-0000-4000-8000-000000000002','m66-inherited',gen_random_uuid(),now()+interval '1 day');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$UPDATE club_memberships SET deleted_at=now()
 WHERE id='66000000-0000-4000-8000-000000000004'$$,'inherited application login can remove a member');
RESET ROLE;
SELECT is((SELECT security_version FROM users WHERE google_sub='member66'),3,'inherited login increments version');
SELECT ok((SELECT revoked_at IS NOT NULL FROM refresh_tokens WHERE token_hash='m66-inherited'),'inherited login revokes sessions');
SELECT * FROM finish();
ROLLBACK;
