#!/usr/bin/env bash
# Exercise the real repair twice, including a failed first attempt, on tmpfs only.
set -euo pipefail
cd "$(dirname "$0")/.."
export LC_ALL=C
endpoint=$(docker context inspect --format '{{.Endpoints.docker.Host}}')
[[ ${DOCKER_HOST:-$endpoint} == unix://* && $endpoint == unix://* ]] || { echo "Local Docker socket required" >&2; exit 1; }
db=$(docker run -d --rm --pull=never --platform linux/amd64 --network none \
  --tmpfs /var/lib/postgresql/data -e POSTGRES_DB=nst_events -e POSTGRES_PASSWORD=synthetic-m67 \
  nst-events-ci-postgres:local)
trap 'docker stop "$db" >/dev/null' EXIT
for ((i=0;i<90;i++)); do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
docker exec "$db" createdb -U postgres tekron_m67_rollout
sql() { docker exec -i "$db" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d tekron_m67_rollout; }
repair=packages/database/prisma/migrations/20261224003800_tekron_m67_club_rollout/migration.sql
{
  echo 'SET client_min_messages=warning;'
  for f in packages/database/prisma/migrations/*/migration.sql; do
    [[ "$f" == "$repair" ]] && break
    cat "$f"
    printf '\n;\n'
  done
} | sql >/dev/null
sql <<'SQL'
INSERT INTO users(id,email,google_sub,full_name,global_role)
SELECT md5(i::text)::uuid, i||'@example.invalid',i::text,'M67 Fixture','STUDENT'
FROM generate_series(1,4) i;
INSERT INTO clubs(id,name) VALUES (md5('club')::uuid,'M67');
INSERT INTO club_memberships(id,user_id,club_id,role,created_at,joined_at,updated_at,deleted_at)
SELECT md5('m'||i)::uuid,md5(i::text)::uuid,md5('club')::uuid,'MEMBER',
 now()-interval '1 month',now()-interval '1 month',NULL,
 CASE WHEN i=2 THEN now()-interval '1 hour' END
FROM generate_series(1,3) i;
-- Preserve a role change visible only in audit history for member 1.
UPDATE club_memberships SET role='CORE_MEMBER' WHERE user_id=md5('1')::uuid;
UPDATE audit_logs SET created_at=CASE WHEN action='UPDATE' THEN now()-interval '1 hour'
 ELSE now()-interval '1 month' END WHERE entity_type='club_membership';
INSERT INTO refresh_tokens(id,user_id,token_hash,family_id,created_at,expires_at,revoked_at)
SELECT gen_random_uuid(),md5(u::text)::uuid,label,md5(family)::uuid,
 now()-age_hours*interval '1 hour',now()+ttl_hours*interval '1 hour',
 CASE WHEN revoked THEN now()-interval '30 minutes' END
FROM (VALUES
 (1,'ancestor','rotated',4,-1,true),(1,'descendant','rotated',0,24,false),
 (1,'other-old','other',2,24,false),(1,'later-login','fresh',0,24,false),
 (2,'removed','removed',2,24,false),(3,'expired','expired',800,-1,false),
 (3,'revoked','revoked',800,24,true),(4,'unrelated','unrelated',800,24,false)
) f(u,label,family,age_hours,ttl_hours,revoked);

CREATE FUNCTION m67_skip() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RETURN NULL; END $$;
CREATE TRIGGER m67_skip BEFORE UPDATE ON refresh_tokens FOR EACH ROW
WHEN (OLD.token_hash='removed') EXECUTE FUNCTION m67_skip();
SQL
if output=$(sql <"$repair" 2>&1) || [[ "$output" != *"Incomplete historical refresh revocation"* ]]; then
  echo "Expected incomplete repair to fail, got $output" >&2
  exit 1
fi
sql <<'SQL'
DO $$ BEGIN
 IF to_regprocedure('public.require_club_session_guard()') IS NOT NULL
    OR EXISTS(SELECT FROM users WHERE security_version<>1)
    OR (SELECT count(*) FROM refresh_tokens WHERE revoked_at IS NOT NULL)<>2
 THEN RAISE EXCEPTION 'Partial repair survived rollback'; END IF;
END $$;
DROP TRIGGER m67_skip ON refresh_tokens;
SQL
for attempt in 1 2; do
  sql <"$repair"
  sql <<'SQL'
SET ROLE nst_app;
SELECT public.require_club_session_guard();
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT FROM users WHERE security_version<>
     CASE WHEN google_sub IN ('1','2') THEN 2 ELSE 1 END)
    OR (SELECT array_agg(token_hash ORDER BY token_hash) FROM refresh_tokens WHERE revoked_at IS NULL)
       IS DISTINCT FROM ARRAY['expired','later-login','unrelated']
 THEN RAISE EXCEPTION 'Unexpected repaired versions or refresh families'; END IF;
END $$;
SQL
done
echo "PASS: M6.7 rollback, historical families, role audit, soft removal, controls and replay"
