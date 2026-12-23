BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '90s';
SET LOCAL search_path = pg_catalog, pg_temp;

-- This entry point becomes visible to the API only when the repair commits.
-- Do not infer installation from a migration filename or a caller-set GUC.
CREATE OR REPLACE FUNCTION public.require_club_session_guard() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- Hold the same table lock as a writer until transaction end so DDL
  -- cannot disable the trigger between validation and the membership write.
  LOCK TABLE public.club_memberships IN ROW EXCLUSIVE MODE;
  IF current_setting('session_replication_role') = 'replica' OR NOT EXISTS (
    SELECT FROM pg_trigger t
    JOIN pg_proc f ON f.oid = t.tgfoid
    JOIN pg_roles owner_role ON owner_role.oid = f.proowner
    WHERE t.tgrelid = 'public.club_memberships'::regclass
      AND t.tgname = 'club_membership_sessions' AND t.tgenabled IN ('O','A')
      AND t.tgtype = 21 -- AFTER ROW, INSERT + UPDATE
      AND t.tgattr::smallint[] @> ARRAY(
        SELECT attnum FROM pg_attribute WHERE attrelid=t.tgrelid AND attname IN ('role','deleted_at'))
      AND f.oid = 'public.apply_club_membership_sessions()'::regprocedure
      AND f.prosecdef AND (owner_role.rolsuper OR owner_role.rolbypassrls)
      AND NOT has_function_privilege('public', f.oid, 'EXECUTE')
      AND NOT has_function_privilege('nst_app', f.oid, 'EXECUTE')
      AND NOT has_function_privilege('nst_worker', f.oid, 'EXECUTE')
      AND has_function_privilege('nst_app','public.lookup_refresh_token(text)','EXECUTE')
      AND NOT has_function_privilege('nst_worker','public.lookup_refresh_token(text)','EXECUTE')
  ) THEN
    RAISE EXCEPTION 'Club session guard unavailable' USING ERRCODE = '55000';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.require_club_session_guard() FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.require_club_session_guard() TO nst_app;
SELECT public.require_club_session_guard();

DO $repair$
DECLARE
  member_count bigint;
  token_count bigint;
  expected_count bigint;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed'
     OR row_security_active('public.users'::regclass)
     OR row_security_active('public.club_memberships'::regclass)
     OR row_security_active('public.audit_logs'::regclass)
     OR row_security_active('public.refresh_tokens'::regclass) THEN
    RAISE EXCEPTION 'Session repair requires READ COMMITTED and full migration-owner visibility';
  END IF;

  -- Use retained memberships (including soft removals). Role updates did
  -- not always advance updated_at. Only match audit rows to their member.
  CREATE TEMP TABLE m67_families ON COMMIT DROP AS
  WITH changes AS (
    SELECT m.user_id, max(greatest(m.created_at, m.joined_at, m.updated_at,
                                   m.deleted_at, a.created_at)) AS cutoff
    FROM public.club_memberships m
    LEFT JOIN public.audit_logs a ON a.entity_id = m.id
      AND a.entity_type = 'club_membership' AND a.action IN ('INSERT','UPDATE')
      AND a.new_state->>'user_id' = m.user_id::text
      AND a.new_state->>'club_id' = m.club_id::text
      AND a.new_state->>'id' = m.id::text
    GROUP BY m.user_id
  )
  SELECT r.user_id, r.family_id
  FROM public.refresh_tokens r JOIN changes c ON c.user_id = r.user_id
  GROUP BY r.user_id, r.family_id, c.cutoff
  HAVING min(r.created_at) <= c.cutoff
     AND bool_or(r.revoked_at IS NULL AND r.expires_at > transaction_timestamp());

  -- As in lookup_refresh_token, lock users before tokens. A new statement
  -- snapshot after the wait includes descendants committed by a rotation.
  PERFORM u.id FROM public.users u JOIN (SELECT DISTINCT user_id FROM pg_temp.m67_families) f
    ON f.user_id=u.id ORDER BY u.id FOR NO KEY UPDATE OF u;

  DELETE FROM pg_temp.m67_families f WHERE NOT EXISTS (
    SELECT FROM public.refresh_tokens r WHERE r.user_id=f.user_id AND r.family_id=f.family_id
    AND r.revoked_at IS NULL AND r.expires_at>transaction_timestamp()
  );
  SELECT count(DISTINCT user_id) INTO expected_count FROM pg_temp.m67_families;
  UPDATE public.users u SET security_version=u.security_version+1
    WHERE u.id IN (SELECT user_id FROM pg_temp.m67_families);
  GET DIAGNOSTICS member_count = ROW_COUNT;
  IF member_count <> expected_count THEN
    RAISE EXCEPTION 'Incomplete historical security version update';
  END IF;

  UPDATE public.refresh_tokens r SET revoked_at=clock_timestamp()
  FROM pg_temp.m67_families f
  WHERE r.user_id=f.user_id AND r.family_id=f.family_id AND r.revoked_at IS NULL;
  GET DIAGNOSTICS token_count = ROW_COUNT;
  IF EXISTS (
    SELECT FROM public.refresh_tokens r JOIN pg_temp.m67_families f
    ON r.user_id=f.user_id AND r.family_id=f.family_id WHERE r.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Incomplete historical refresh revocation';
  END IF;
  RAISE NOTICE 'Club session repair updated % users and revoked % tokens', member_count, token_count;
END;
$repair$;
COMMIT;
