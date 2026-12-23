#!/usr/bin/env bash
# Run only against an already seeded, disposable loopback API.
set +x
set -euo pipefail
umask 077
[[ ${BASE_URL:-} =~ ^http://127\.0\.0\.1:[0-9]+$ && -f ${LOADTEST_USERS_FILE:-} ]] || {
  echo 'Require a loopback origin and synthetic user fixture' >&2
  exit 2
}
out=${1:?provide a new directory for local results}
mkdir -m 700 "$out"
# Startup is a separate gate. Never retry a failed measurement.
ready=false
for i in {1..30}; do
  if [[ $(curl --noproxy '*' --max-time 2 -so /dev/null -w '%{http_code}' "$BASE_URL/ready") == 200 ]]; then
    ready=true
    break
  fi
  sleep 1
done
[[ $ready == true ]] || { echo 'Readiness timed out' >&2; exit 1; }
export PROFILE=smoke ATT_PROFILE=standard K6_NO_USAGE_REPORT=true
export K6_SUMMARY_TREND_STATS='avg,min,med,max,p(90),p(95),p(99)'
export RAMP_UP=${RAMP_UP:-2s} HOLD=${HOLD:-5s} RAMP_DOWN=${RAMP_DOWN:-2s}
export SMOKE_VUS=${SMOKE_VUS:-2} SMOKE_DURATION=${SMOKE_DURATION:-6s}
export BROWSING_VUS=${BROWSING_VUS:-3} REG_VUS=${REG_VUS:-4} ATT_VUS=${ATT_VUS:-4}
export SSE_VUS=${SSE_VUS:-2} SSE_HOLD_SECONDS=${SSE_HOLD_SECONDS:-5}
export MIXED_BROWSING_VUS=${MIXED_BROWSING_VUS:-2} MIXED_REG_VUS=${MIXED_REG_VUS:-2}
export MIXED_ATT_VUS=${MIXED_ATT_VUS:-2} MIXED_SSE_VUS=${MIXED_SSE_VUS:-2}
result=0
for script in "$(dirname "$0")"/../scenarios/0[1-6]-*.js; do
  name=$(basename "$script")
  if k6 run -q --summary-export="$out/$name.json" "$script" >"$out/$name.log" 2>&1; then
    echo "PASS $name"
  else
    echo "FAIL $name"
    result=1
  fi
done
exit "$result"
