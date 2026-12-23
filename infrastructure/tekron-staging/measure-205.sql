-- Approved sanitized pre-205 rehearsal clone only. No per-user output.
-- Run separately from the migration runner. This snapshot cannot predict races.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '90s';
SET LOCAL search_path = pg_catalog, pg_temp;
DO $visibility$
BEGIN
  IF row_security_active('public.users'::regclass)
     OR row_security_active('public.club_memberships'::regclass)
     OR row_security_active('public.audit_logs'::regclass)
     OR row_security_active('public.refresh_tokens'::regclass) THEN
    RAISE EXCEPTION 'Incomplete visibility for aggregate rehearsal';
  END IF;
END;
$visibility$;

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
), families AS (
  SELECT r.user_id, r.family_id, min(r.created_at) <= c.cutoff AS historical,
         count(*) FILTER (WHERE r.revoked_at IS NULL) AS unrevoked,
         count(*) FILTER (WHERE r.revoked_at IS NULL AND r.expires_at > transaction_timestamp()) AS live
  FROM public.refresh_tokens r JOIN changes c ON c.user_id = r.user_id
  GROUP BY r.user_id, r.family_id, c.cutoff
), affected AS (
  SELECT DISTINCT user_id FROM families WHERE historical AND live > 0
)
SELECT (SELECT count(*) FROM affected) AS expected_version_bumps,
       count(*) FILTER (WHERE historical AND live > 0) AS affected_families,
       coalesce(sum(unrevoked) FILTER (WHERE historical AND live > 0), 0) AS expected_revocations,
       coalesce(sum(live) FILTER (WHERE historical), 0) AS live_tokens_in_scope,
       count(*) FILTER (WHERE NOT historical AND live > 0) AS later_live_families_to_preserve,
       (SELECT coalesce(sum(security_version), 0) FROM public.users) AS version_total,
       (SELECT count(*) FROM public.refresh_tokens WHERE revoked_at IS NULL) AS unrevoked_total
FROM families;
COMMIT;
