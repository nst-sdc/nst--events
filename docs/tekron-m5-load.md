# Tekron M5 staging load rehearsal

**BLOCKED for representative load.** SRE owns the isolated environment, rate budget, data removal and stop decision. Fest operations supplies the expected opening burst, eligible attendance, team mix, number of gate lanes, average scan time and schedule overlap. Finance and communications must confirm provider isolation. Smoke results cannot establish launch capacity.

## Local baseline

Six scenarios ran against loopback with 16 synthetic users, two-second ramps and a five-second hold. Smoke ran at two virtual users for six seconds. Mixed used eight virtual users. All 180 checks passed. M4 measured 185 checks with the same settings. These are duration-based runs, and iteration counts can vary.

| Profile | p50 / p95 / p99 in ms | Raw HTTP failures | Checks |
|---|---|---|---|
| Smoke | 9.62 / 38.87 / 79.24 | 0% | 72 |
| Browse | 18.37 / 60.80 / 65.31 | 0% | 21 |
| Registration | 10.54 / 82.31 / 128.33 | 0% | 30 |
| Attendance | 9.54 / 67.41 / 132.92 | 0% | 14 |
| SSE | 4999.95 / 5000.12 / 5000.13 | 100% | 3 |
| Mixed | 9.83 / 5000.14 / 5000.54 | 7.5% | 40 |

The SSE scenario counts an expected timeout after a five-second hold as a healthy connection. Both SSE hold metrics were 100%. The mixed HTTP p95 values were 19.01 ms for browsing, 86.16 ms for registration and 144.75 ms for attendance. Recheck the tails under dedicated resources. The generic registration p95 increased from 19.06 ms in M4 to 82.31 ms. Concurrent builds and tests and the small samples prevent attribution. Do not infer a regression or improvement from these samples.

Pool counters advanced 366 acquisitions, 46.77 ms aggregate acquisition time, one empty-pool acquisition and zero cancellations. No jobs were overdue in the final queue sample, so oldest due age was undefined. The PostgreSQL end sample was 0.03% CPU and 248.4 MiB memory. Peak utilization, full request-to-email latency and sustained queue growth remain unmeasured.

## Staging protocol

1. Provision a separate cluster and database or disposable clone with synthetic data only. Match production API replica count, worker concurrency, ingress, SSE idle timeout, PgBouncer mode and database tier. Disable public access, disable paid submissions and isolate all external delivery. Record release identities and initial counters. Reconcile seat counts, teams and jobs before each run.
2. Use event-specific forecasts. Compute booking attempts per second from expected applicants divided by opening-window seconds. Estimate active clients from that rate times mean journey seconds. Compute gate scans per second from staffed lanes divided by mean scan seconds. Count expected simultaneous SSE viewers separately. Prepare a fixture pool at least as large as the number of distinct intended bookings and enough fresh events to repeat each stage. Measure actual rates and stop if the generator becomes the bottleneck.
3. Run one canary per action. Require known successful registrations, an intentional duplicate, a known full event, one team join, one valid QR scan, a repeated scan and a notification in the sink. Confirm no real recipients or production writes.
4. Start at 10% of the approved forecast for five minutes. Hold 25%, 50%, 75% and 100% for ten minutes each, with two-minute ramps and review between steps. If approved, run a two-minute opening burst at 125%, then a 30-minute soak at expected peak and a monitored ten-minute drain. Never exceed the approved ceiling. Repeat each measured stage with fresh fixtures and report every run.
5. During a separate recovery run, queue several batches over 200 due notices. Measure completion within the reminder and start windows. Stop and restart one worker at the approved checkpoint. Confirm expired notices are suppressed, unknown outcomes are held and the queue drains. Check actual SSE event delivery and reconnect ordering with browser clients during one replica restart.
6. Capture per-route p50, p95, p99, achieved requests per second, expected conflicts by business reason, unexpected HTTP errors, dropped iterations, client CPU, API and worker saturation, pool wait deltas, cancellations, PostgreSQL CPU and memory, queue age, stale leases and delivery disposition at 10-second intervals. Retain redacted metrics and reconciliation counts. Remove only the disposable fixture environment after sign-off.

### Commands and scope

Use a private, operator-verified loopback tunnel to the isolated ingress for the existing generic scenarios. Do not change the production host block. Supply the generated private users file and fixture environment from the staging operator. Keep the tunnel and generator under observation, since either can limit throughput. The following is the initial low-volume calibration only.

```sh
export BASE_URL=http://127.0.0.1:43875
export LOADTEST_USERS_FILE="$PRIVATE_DIR/users.json"
RAMP_UP=30s HOLD=2m RAMP_DOWN=30s SSE_HOLD_SECONDS=30 \
BROWSING_VUS=3 REG_VUS=4 ATT_VUS=4 SSE_VUS=2 \
MIXED_BROWSING_VUS=2 MIXED_REG_VUS=2 MIXED_ATT_VUS=2 MIXED_SSE_VUS=2 \
tests/load/scripts/tekron-smoke.sh "$NEW_PRIVATE_RESULTS"
```

For subsequent mixed stages use explicit reviewed VU counts, synthetic credentials scoped to the run and a new output directory per stage. The staged profile has large defaults. Require all variables before starting.

```sh
PROFILE=staged RAMP_UP=2m HOLD=10m RAMP_DOWN=2m SSE_HOLD_SECONDS=60 \
MIXED_BROWSING_VUS="${BROWSE_BUDGET:?}" MIXED_REG_VUS="${REG_BUDGET:?}" \
MIXED_ATT_VUS="${GATE_BUDGET:?}" MIXED_SSE_VUS="${STREAM_BUDGET:?}" \
K6_NO_USAGE_REPORT=true K6_SUMMARY_TREND_STATS='med,p(95),p(99),max' \
k6 run --summary-export="${NEW_PRIVATE_RESULTS:?}/mixed.json" tests/load/scenarios/06-mixed-10k.js
```

The generic HTTP suite uses /v1/events/{id}/register and attendance routes. It accepts several 4xx outcomes. Record successful creations separately so an all-conflict run cannot pass acceptance. Require an additional instrumented participant rehearsal using /v1/tekron/events/{id}/register, team creation and join-by-code, authenticated pass refresh and staff /v1/events/{id}/check-ins. Use separate participant and staff sessions, never log QR material and compare final seats, team membership, ticket ownership and scan counts with the fixture ledger. The existing local `scripts/tekron-qa.sh --isolated --profiles` exercises those functional boundaries without measuring HTTP throughput. Building or provisioning the institutional traffic generator and its dedicated sessions remains an SRE staging dependency.

### Acceptance and abort criteria

Proposed thresholds need SRE and operations approval. Retain the existing k6 scenario thresholds. Pause increases if non-SSE 5xx exceed 1% over five minutes, any database acquisition is canceled, the oldest due job exceeds two minutes, or route latency exceeds its agreed limit in two consecutive windows. Stop immediately on an unexpected external delivery, duplicate charge, oversell, double admission, lost booking, incorrect user assignment or unexpected privileged action. Preserve evidence and isolate the environment. Require a clean reconciliation, observed notification recovery, healthy streaming delivery and a repeatable passing forecast before any capacity claim.
