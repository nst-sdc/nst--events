#!/usr/bin/env bash
# Private, disposable PostgreSQL rehearsal. No production URLs or provider credentials.
set +x
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(git branch --show-current) == tekron ]] || exit 1
[[ ${1:-} == --isolated ]] || { echo "Use --isolated to start a disposable rehearsal" >&2; exit 2; }
[[ $# == 1 || ( $# == 2 && ( $2 == --profiles || $2 == --stress || $2 == --interactive || $2 == --full ) ) ]] || exit 2
endpoint=$(docker context inspect --format '{{.Endpoints.docker.Host}}')
[[ ${DOCKER_HOST:-$endpoint} == unix://* && $endpoint == unix://* ]] || { echo "Local Docker socket required" >&2; exit 1; }
umask 077
POSTGRES_PASSWORD=$(openssl rand -hex 24)
export POSTGRES_PASSWORD
app=$(openssl rand -hex 24)
worker=$(openssl rand -hex 24)
db_name="tekron_qa_$(openssl rand -hex 8)"
db=$(docker run --pull=never -d --rm --platform linux/amd64 --tmpfs /var/lib/postgresql/data \
  --label tekron.qa=true -p 127.0.0.1::5432 -e POSTGRES_PASSWORD -e POSTGRES_DB=nst_events \
  nst-events-ci-postgres:local)
unset POSTGRES_PASSWORD
cleanup() {
  trap '' INT TERM HUP
  if [[ -n ${server_pid:-} ]]; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
  if [[ -n ${launch_dir:-} ]]; then
    rm -f "$launch_dir/open.html" "$launch_dir/pending.html" "$launch_dir/rehearsal.test" "$launch_dir/output"
    rmdir "$launch_dir" || echo "QA directory cleanup incomplete" >&2
  fi
  docker stop "$db" >/dev/null
  echo "QA stopped run=${db:0:12} actor=$(id -un) time=$(date -u +%FT%TZ)"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
echo "QA started run=${db:0:12} actor=$(id -un) time=$(date -u +%FT%TZ)"
for i in {1..60}; do
  docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -d nst_events >/dev/null && break
  sleep 1
done
sql() { docker exec -i "$db" psql -Xq -U postgres -d nst_events -v ON_ERROR_STOP=1; }
migrations=(packages/database/prisma/migrations/*/migration.sql)
{ echo 'SET client_min_messages=warning;'; for f in "${migrations[@]}"; do cat "$f"; echo; echo ";"; done; } | sql >/dev/null
echo "Applied ${#migrations[@]} migrations"
admin=$(openssl rand -hex 24)
printf "ALTER ROLE postgres PASSWORD '%s'; ALTER ROLE nst_app PASSWORD '%s'; ALTER ROLE nst_worker PASSWORD '%s';\n" "$admin" "$app" "$worker" | sql
# Historical grants target nst_events. Rename only this new tmpfs database
# once migration connections close, keeping the test binary isolated by name.
docker exec "$db" psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1 -c "ALTER DATABASE nst_events RENAME TO $db_name"
port=$(docker port "$db" 5432/tcp)
[[ $port =~ ^127\.0\.0\.1:[0-9]+$ ]] || exit 1
cd services/backend
export DATABASE_URL="postgres://nst_app:$app@$port/$db_name?sslmode=disable"
export WORKER_DATABASE_URL="postgres://nst_worker:$worker@$port/$db_name?sslmode=disable"
export DIRECT_DATABASE_URL="postgres://postgres:$admin@$port/$db_name?sslmode=disable"
export ADMIN_DATABASE_URL=$DIRECT_DATABASE_URL
unset app worker admin
# Run only the in-process suites with explicitly injected test dependencies.
export PAYMENTS_MODE=off MAILER_MODE=noop EMAIL_MODE=noop AWS_EC2_METADATA_DISABLED=true
unset RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET PAYMENT_WEBHOOK_SECRET AWS_SES_FROM_EMAIL
if [[ ${2:-} == --interactive ]]; then
  launch_dir=$(mktemp -d "${TMPDIR:-/tmp}/tekron-qa.XXXXXXXX")
  export TEKRON_QA_DIR="$launch_dir"
  echo "When the server is ready, open the private one-use launcher at $launch_dir/open.html"
  # Keep the actual test process as a direct child so TERM can stop the listener.
  go test -c -tags tekronqa -o "$launch_dir/rehearsal.test" ./tests/integration
  cd tests/integration
  mkfifo "$launch_dir/output"
  awk '
    /tekron_interactive_test.go:[0-9]+:/ {print "QA fixture failure at", $1}
    /^QA (ready|action|closed)/ || /^--- (PASS|FAIL|SKIP)/ {print; fflush()}
    /^--- PASS:/ {ok=1}
    END {if (!ok) exit 1}' <"$launch_dir/output" &
  filter_pid=$!
  "$launch_dir/rehearsal.test" -test.timeout=32m -test.v -test.run='^TestInteractiveTekron$' >"$launch_dir/output" 2>&1 &
  server_pid=$!
  result=0
  wait "$server_pid" || result=$?
  unset server_pid
  wait "$filter_pid" || result=1
  exit "$result"
fi
run_suite() {
  go test -race -p 1 -v "$@" 2>&1 | awk '
  /^[[:space:]]+[a-zA-Z0-9_]+_test.go:[0-9]+:/ {site=$1}
  /--- FAIL:/ {if (site) print "Review assertion at",site; site=""}
  /^--- SKIP:/ { skipped=1 }
  /^--- PASS: Test/ { passed++ }
  /^--- (PASS|FAIL|SKIP): Test[A-Za-z0-9_]+ / {print $2, $3, $4}
  /^ok[[:space:]]|^FAIL[[:space:]]/ {print $1, $2, $3}
  END { if (skipped || !passed) exit 1 }'
}
if [[ ${2:-} == --profiles ]]; then
  # Serialized database fixture profiles complement HTTP load measurements.
  rounds=${TEKRON_ROUNDS:-3}
  budget=${TEKRON_TIMEOUT_SECONDS:-120}
  [[ $rounds =~ ^([1-9]|10)$ && $budget =~ ^[1-9][0-9]{0,3}$ ]] || exit 2
  run_suite -count="$rounds" -timeout="${budget}s" ./tests/integration -run '^TestTekron(68Team|M1Critical|M2Registration)'
  run_suite -count="$rounds" -timeout="${budget}s" ./internal/worker -run '^Test(NoticeClockBoundariesAndBacklog|WorkerJSONBEnqueueStaleLeaseAndIdempotentHandlers)$'
  exit
fi
if [[ ${2:-} == --full ]]; then
  run_suite -count=1 -timeout 100s ./...
  exit
fi
run_suite -count=1 ./tests/integration -run '^TestTekron'
run_suite -count=1 ./internal/modules/{fest,payment,tekronreg,tekronresults} ./internal/worker
if [[ ${2:-} == --stress ]]; then
  run_suite -count=3 ./tests/integration -run '^TestTekron(66Direct|M2Concurrent|M2Registration|M1Payment|M1Critical|12Staff|13Staff)'
fi
