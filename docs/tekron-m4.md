# Tekron 3.0 M4 release checklist

**20 December 2026 · NOT READY for production.** Local verification passed. The checked-in staging template still has placeholder images and staging inputs are missing. No provider call, real participant communication, deployment or Git publication occurred.

Local worktree inventories are not part of the release documentation. Work stayed on `tekron` at `c6f81ef`, tracking `origin/main`, and the index stayed empty. See the [earlier report](tekron-follow-up.md) for the earlier intermittent worker failure with 25 older jobs, queue isolation changes and historical test evidence.

## Findings and disposition

| Priority | Finding | Disposition and regression evidence |
|---|---|---|
| P1 | A crash between provider acceptance and receipt persistence could repeat a refund. A mismatched receipt could settle the wrong submission. | PASS locally. Commit a dispatch marker and audit before network I/O. Hold ambiguous attempts. Check the payment and refund references and full amount before settlement. A receipt alone stays pending. The fault test failed before the fix. Two racing handlers, response loss and cancellation before receipt persistence now produce one call per uncertain attempt. |
| P1 | Expired mail dispatch leases and transport retries could repeat accepted messages. | PASS locally. Disable automatic SES SDK retries. Explicit rejection follows bounded job retry rules. Ambiguous responses, missing receipts and reclaimed expired sends require reconciliation. A final abandoned lease remains visible to the report. Delivery has no exactly-once guarantee. |
| P1 | Mobile account changes could overlap a 401 retry or refresh persistence. | PASS locally. Bind retries to the initiating session, serialize credential writes, discard late refresh results and revalidate restored continuation paths. Test account changes during request and refresh, logout and invalid stored links. |
| P1 evidence gap | Privileged webhook transaction cleanup previously lacked physical reuse evidence. | PASS. A signed refund conflict rolls back and a matching event commits. For each, a fixture row lock identifies the waiting PostgreSQL backend. The next participant transaction asserts the same PID, app identity, empty privileged role and invisible foreign payment. Then the participant registrations route succeeds. A separate worker connection has worker identity and no inherited principal or role. No grants or policies changed. |
| P2 | A slow pass response could display an expired QR. Checkout accepted malformed origins. | PASS locally. Discard expired responses, request no-store, abort and clear on background, refresh on foreground and restrict checkout to a canonical HTTPS origin. No pass is stored in React Query. Tests cover offline retry, duplicate taps, confirmation, team and solo journeys, consent, waitlist, web return, points and revocation. |
| P2 | Stopping the interactive shell could strand its child. | PASS. Launch the tagged binary directly and reap it on exit. Normal browser completion and a separate TERM after readiness removed the launcher directory and isolated container. TERM also verified the server PID exited. SIGKILL and host loss still require operator cleanup. |
| P2 | API response and request shapes were generic or advertised denied operations. | PASS for revised contracts. Typed order and receipt fields, payment states, conflicts, optional versions, timing changes, participant requests, QR variants and binary certificate responses. Reserved mutations document 403. OpenAPI 3.1 null unions corrected 13 draft validation errors. The generated union required the existing runtime's jsonmerge dependency. |
| P2 | Staging inputs and release images could be left unresolved. | FAIL on the unrendered release inputs. Offline tests pass for synthetic staging and production overlays. Supply immutable images and private inputs, then rerun the preflight. |
| P3 | 17 dashboard lint findings | PASS. Removed five unused bindings, updated ten images with appropriate sizing and alt text, and corrected two navigation sites. Remote images remain direct where hosts vary. Internal intent continuation uses router replacement. OAuth still starts a document navigation. No rule suppressions. |
| P3 | Load harness started before the service was ready. | PASS after harness fix. The initial smoke run saw two 503s on the first readiness requests and failed the error threshold. The initial metrics connection also preceded startup. Added a bounded readiness gate before measurement. Retained the original thresholds. |
| P3 | Test harness and contract maintenance | The first expanded mobile run had two fixture failures. Updated the successful refresh mock to change the store, unmounted the first render and used supported DOM queries. Redocly still reports 110 advisories, including missing operation IDs. Five unrelated pre-existing trailing blank lines remain in AGENTS.md and the Phase M, Q, R and S1 audit reports. Scoped whitespace checks pass. |

## Lifecycle and operational decisions

| Operation under /v1 | Current policy and effect | Decision owner |
|---|---|---|
| POST staff/events, PATCH staff/events/{id}, POST publish, unpublish, end or cancel subroutes | Explicit 403 for all organizer roles. No state change or downstream side effects. No dedicated postpone transition. | Fest leadership must approve who may author, release, postpone, end or cancel and who reviews each action. |
| PATCH staff/events/{id}/timings | SRC_2YR and SRC_1YR across the fest, HEAD within the department. SUBHEAD and VOLUNTEER excluded. Audited event start/end changes notify staff and participants. Future clock notices follow the changed schedule. No automatic rebooking or payment changes. | Fest operations approves allowed timing shifts, registration cutoffs and participant communication. |
| Authorized data transition to cancelled visibility | Migration 032 queues a cancellation for registered, pending-payment and waitlisted participants. Venue-only changes queue schedule notices. No automatic cascade through bookings, teams, refund settlement, waitlists or certificates is implied. | Fest lead and finance must agree on capacity release, team handling, refunds, waitlist closure and certificate validity before enabling cancellation. |
| Participant cancellation and POST staff/payments/{id}/refund | Participant cancellation follows existing eligibility and cutoff rules and can queue a refund. Manual staff refund is denied. No new exception authority. | Finance and fest leadership must approve exception roles, dual review and reconciliation. |
| Results and certificates | Publication and issuance enqueue notices. Withdrawal or revocation suppresses stale pending work. Already delivered mail cannot be recalled. | Results lead approves corrections, replacement certificates and any follow-up messages. |
| Reminder and start clock | Eligible confirmed, unchecked attendees only. Reminder interval is [−60, −5) minutes. Start interval is [0, 10) minutes capped by event end. Duplicate transitions and jobs deduplicate. A 201-recipient fixture crosses the 200-row cap. A delayed job with the correct schedule stamp is consumed without sending after its window. | Communications and operations must approve these windows, missed messages and uncertain-delivery handling. |

Follow the [reconciliation procedure](tekron-operations.md#uncertain-submissions). A gateway timeout never authorizes another attempt. Durable reservations survive loss of the order response or cancellation of the request after simulated gateway acceptance. The payment suite exercises webhook-first processing, duplicates, late capture after cancellation or expiry, cancellation versus confirmation and mismatch persistence. Simulation uses a canceled context at the persistence boundary. Provider durability, real crash recovery and settlement still need sandbox evidence.

## Verification record

Counts overlap between suites. The default Go run can skip DB-dependent cases. The isolated run supplies real database roles.

| Gate | Outcome |
|---|---|
| Go formatting, vet, tagged vet, race and production builds | PASS. 40 packages reported ok under race. API and worker built. |
| Direct PostgreSQL | PASS. 151 top-level tests across 40 packages, zero top-level failures or skips. Stress ran 56 test invocations. Separate profiles ran 15 invocations covering team capacity, QR, queue backlog and restart. |
| PgBouncer transaction mode | PASS. 34 tests in exec and 34 in simple_protocol, including commit and rollback reuse. |
| Fresh schema and generated code | PASS. 200 migrations, 4 database schema tests, 8 pgTAP scripts covering 94 planned assertions, 15 drift tests. Prisma 5.22 generated 14 identical client files on repeat. SQL and Prisma paths matched the tracked normalized schema. sqlc 1.31.1 output matched byte for byte. Repeated Go and TypeScript OpenAPI generation matched. No migration edits. |
| Compatibility | PASS for three legacy business-domain, registration and worker integration tests compiled from an archive of c6f81ef against the new schema. The archived API and worker built. NOT TESTED for an exact previously deployed Tekron binary or rolling mixed-version operation. |
| Dashboard | PASS. Typecheck, 534 tests, lint with zero errors or warnings and production build. Four additional timezone checks passed in America/New_York. |
| Mobile | PASS. Typecheck, 515 tests, Android and iOS Expo release bundle exports. Component tests run with mocks. No simulator, signed native build or physical device acceptance. |
| Shared package | PASS. Typecheck and 33 tests. |
| Browser and interactive rehearsal | PASS. Two Tekron Playwright tests, three local signed-fixture auth tests, 17 interactive actions, guest denial, one-use launcher and termination cleanup. |
| Test tooling | PASS. Registry verified 39 suites. Runner 11, roles 7, rollout 8, migration helper 36 and preflight 4. The runner intentionally exercises a failing child suite. |
| Preflight | PASS for synthetic fixtures and production binary inspection. BLOCKED on 17 absent staging inputs. FAIL for both placeholder image tags. |
| Security assessment | PASS for the specified pooled-role regression and existing functional policy tests. NOT TESTED for the requested adversarial review of every migration and privileged function. No independent assurance. |

Selected output from `go test -race -count=1 ./...` follows. The final microbenchmarks measured 1,105 ns/op and 17 allocations for rendering a reminder, 2,220 ns/op and 39 allocations for verifying a ticket, and 1,119 ns/op and 39 allocations for concurrent verification.

```text
ok   github.com/nst-sdc/nst--events/services/backend/internal/modules/payment  1.540s
ok   github.com/nst-sdc/nst--events/services/backend/internal/worker           1.695s
ok   github.com/nst-sdc/nst--events/services/backend/tests/integration         1.560s
```

Normalized public schema SHA-256 is `62baa9d59e1e940739ad60237bec9ae6570ead5ebb2f5780a1cab688ff85f829`. Both paths exclude Prisma bookkeeping, ownership and ACLs, so this comparison establishes structural parity only. Migration 032 adds lifecycle triggers, deduplication and the worker scheduler and eligibility functions. Migration 033 grants the profile organization helper to the app role. Keep restrictive update policies. Deploy schema first and drain older consumers before dispatching new jobs. The archived revision predates the Tekron worker and cannot demonstrate that older Tekron consumers handle uncertainty markers safely.

The mobile app requests the owner-only, confirmed-registration QR format. The legacy endpoint still returns signing material if the format is omitted. The pass stays in memory and clears on background. OS screen capture and app-switcher timing remain device acceptance items. Session credentials use SecureStore. Checkout opens the web dashboard without app tokens. Mobile shows authenticated certificate status. PDF download and withdrawal handling were exercised on the authenticated dashboard. Native PDF download is outside this flow.

## Load and recovery evidence

The [smoke runner](../tests/load/scripts/tekron-smoke.sh) requires a seeded loopback API and private synthetic user file. It rejects non-loopback targets. The local run used 16 synthetic users, 2-second ramps, a 5-second hold, 2 smoke VUs for 6 seconds and 8 mixed VUs. The mixed scenario filename refers to a larger profile that was **not run**. Browsing and registration exercise the existing generic HTTP routes. Use the isolated Tekron profiles for team membership, participant QR, worker recovery and 201 due notices. The latter are repeated transactional regressions, not throughput measurements.

| Scenario | p50 ms | p95 ms | p99 ms | Raw HTTP failure rate | Checks passed |
|---|---:|---:|---:|---:|---:|
| Smoke | 4.30 | 13.60 | 48.28 | 0% | 72 |
| Browse | 4.85 | 9.56 | 13.15 | 0% | 21 |
| Registration contention | 8.37 | 19.06 | 43.75 | 0% | 33 |
| Attendance | 13.12 | 55.86 | 128.35 | 0% | 16 |
| SSE | 4999.64 | 4999.99 | 5000.02 | 100% | 3 |
| Mixed | 11.05 | 4999.77 | 4999.84 | 7.5% | 40 |

All 185 checks passed. k6 records intentional five-second SSE hold timeouts as failed HTTP requests. The hold-health metric was 100% in both scenarios. This tests connection lifetime only. Mixed p95 for browsing, registration and attendance was 21.55, 82.57 and 104.93 ms respectively. API pool counters increased by 378 acquisitions and 44.72 ms cumulative acquisition time, with one empty-pool wait and zero cancellations. The end sample had no due jobs, so oldest due age was undefined. PostgreSQL container CPU was 0.06% and memory 246.6 MiB at the end. These are spot readings. No peak resource, sustained queue age or production capacity estimate is available.

Override `LOADTEST_USER_COUNT` during seed. Set `BROWSING_VUS`, `REG_VUS`, `ATT_VUS`, `SSE_VUS`, the corresponding mixed controls, `RAMP_UP`, `HOLD`, `RAMP_DOWN`, `SMOKE_DURATION`, `SSE_HOLD_SECONDS`, `P95_MS`, `P99_MS`, `MAX_ERROR_RATE` and `MIN_SUCCESS_RATE` as appropriate. Threshold overrides apply where the scenario measures the corresponding metric. Isolated fixture profiles use `TEKRON_ROUNDS` (1–10) and `TEKRON_TIMEOUT_SECONDS` per package. They deliberately serialize shared queue work.

## Command record

Run from the repository root unless a subshell changes directory. `D` was a private temporary directory. Local helper copies used unique container names, tmpfs databases, loopback bindings and generated disposable settings. They are run records, not a dependency of the checked-in QA runner. No production settings were sourced. Keep database preparation on a new, disposable cluster. The CI helper recreates its test database.

```sh
git status --short --branch
git ls-files -mo --exclude-standard -z | xargs -0 shasum
git log -1 --oneline
(cd services/backend && make lint-openapi && make generate-api)
(cd services/backend && shasum internal/http/openapi/openapi.gen.go ../../packages/shared/src/generated/openapi.ts >"$D/m4/genfinal" && make generate-api && shasum -c "$D/m4/genfinal")
(cd services/backend && gofmt -s -w . && go vet ./... && go vet -tags tekronqa,integration ./tests/integration && go test -race -count=1 ./... && go build ./cmd/...)
(cd services/backend && go build -o "$D/m4/bin/" ./cmd/... && go test -bench=. -benchmem ./internal/modules/mailer ./internal/modules/checkin ./internal/worker)
scripts/tekron-qa.sh --isolated --full
scripts/tekron-qa.sh --isolated --stress
scripts/tekron-qa.sh --isolated --profiles
scripts/tekron-qa.sh --isolated --interactive
node tests/e2e/tekron-rehearsal.cjs "$launcher"
python3 "$D/m4/interrupt.py"
bash "$D/dbmatrix"
bash "$D/schema7" --isolated
bash "$D/regensql" --isolated
cmp services/backend/db/schema.sql "$D/regen.sql"
diff -qr services/backend/internal/database/sqlc "$D/fullproj/internal/database/sqlc"
PG_DUMP_BIN="$D/readci" DATABASE_URL=local bash services/backend/db/generate-schema.sh "$D/ci-normal4"
cmp "$D/ci-normal4" "$D/regen.sql"
DATABASE_URL=postgresql://127.0.0.1:1/unused pnpm --filter @nst/database db:generate
shasum -c "$D/m4/pc"
git archive HEAD services/backend packages/database/prisma/migrations | tar -xf - -C "$D/m4/old"
bash "$D/m4/legacy" --isolated
python3 -B scripts/ci/runner.py --verify-registry
python3 -B scripts/ci/runner_test.py
node tests/unit/ensure-dev-roles.test.js
KUBECONFIG=/dev/null bash tests/unit/deploy-rollout.test.sh
KUBECONFIG=/dev/null bash tests/unit/deploy-migration.test.sh
CI_POSTGRES_IMAGE=nst-events-ci-postgres:local DOCKER_DEFAULT_PLATFORM=linux/amd64 bash tests/unit/ci-schema-drift.test.sh
(cd packages/shared && pnpm typecheck && pnpm test)
(cd apps/dashboard && pnpm typecheck && pnpm test && pnpm lint)
(cd apps/dashboard && TZ=America/New_York pnpm exec vitest run tests/tekron-time.test.ts)
(cd apps/dashboard && NEXT_TELEMETRY_DISABLED=1 API_INTERNAL_URL=http://127.0.0.1:43872 NEXT_PUBLIC_API_URL=http://127.0.0.1:43872 pnpm build)
pnpm exec playwright test --config tests/e2e/tekron.config.ts --output "$D/playout14"
bash "$D/authfinal" --isolated
(cd apps/mobile && pnpm typecheck && pnpm test)
(cd apps/mobile && export EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_PUBLIC_API_URL=https://qa.invalid EXPO_PUBLIC_WEB_APP_URL=https://qa.invalid && pnpm exec expo export --platform android --output-dir "$D/android14" && pnpm exec expo export --platform ios --output-dir "$D/ios14")
bash "$D/m4/load2" --isolated
git diff --check -- apps services packages scripts tests docs/tekron*
```

The [earlier command record](tekron-follow-up.md) describes the temporary matrix layout. The underlying checks in these private environments were as follows.

```sh
bash "$D/service8" prepare-db
bash "$D/service8" run-pgbouncer-test exec
bash "$D/service8" run-pgbouncer-test simple_protocol
PG_CONTAINER="$name-postgres" bash scripts/ci/pgtap.sh
(cd packages/database && pnpm exec prisma validate && pnpm typecheck && pnpm test:e2e)
(cd services/backend && DATABASE_URL="$DIRECT_DATABASE_URL" bash db/generate-schema.sh "$D/regen.sql")
(cd "$D/fullproj/db" && "$D/sqlc" generate)
(cd "$D/m4/old/services/backend" && go build -o "$D/m4/old/" ./cmd/... && PGX_EXEC_MODE=exec go test -tags=integration -race -count=1 -v ./tests/integration -run '^TestPhase(EBusiness|FRegistrations|GWorker)')
pnpm exec playwright test --config "$D/auth.config.js" --output "$D/auth-out"
"$root/tests/load/scripts/tekron-smoke.sh" "$D/m4/smoke"
```

The local load and legacy browser fixtures used a temporary Go overlay binding only to loopback. The browser config selected auth-verification.spec.ts and a single Playwright worker. The load harness seeded through tests/load/scripts/seed-load-test-data.ts in a private directory, sampled protected API metrics and ran the read-only reconciliation SQL. Temporary user and environment files were removed.

## Offline staging preflight

Use Python with PyYAML, kubectl's local kustomize renderer, and Go. Feed the checker the effective settings from protected CI, including separate database URLs, web/API origins, OAuth settings, cookie and token secrets, metrics authentication and explicit payment and mail modes. See the [configuration reference](tekron-operations.md#configuration-reference). Stage payments off or use sandbox credentials. Production accepts off or live only. Staging permits noop mail. SES requires a region and verified sender. Use distinct app and worker roles on the same TLS database endpoint. The checker assumes the checked-in ingress hosts and namespaces and requires immutable image tags or digests. Changes to that topology require review.

```sh
python3 -m venv "$D/pref"
"$D/pref/bin/python" -m pip install PyYAML==6.0.5
KUBECONFIG=/dev/null "$D/pref/bin/python" -B -m unittest scripts/ci/tekron_preflight_test.py
KUBECONFIG=/dev/null kubectl kustomize infrastructure/kubernetes/go/overlays/staging >"$D/m4/staging.yaml"
"$D/pref/bin/python" -B scripts/tekron_preflight.py staging "$D/m4/staging.yaml" "$D/m4/bin"
```

The local template check used an empty environment apart from PATH and HOME. Exit 1 means invalid configuration, exit 2 means missing inputs only, and exit 0 means offline checks passed. Diagnostics list field names only. The migration fingerprint covers ordered directory names and file digests. Review and update scripts/tekron-migrations.sha256 with each approved migration. The checker inspects binary package metadata and known rehearsal markers, probes, Secret references and image syntax. It does not fetch Kubernetes Secrets, prove image provenance, exercise TLS or test provider access. Inject actual release image references in the rendered manifest before staging.

## External gate owners

Commands below are for the responsible owners in their approved isolated environment. None was run against a live environment. Use private client profiles and redacted evidence. Never pass real credentials in command arguments.

| Gate | Status | Owner and acceptance |
|---|---|---|
| Staging release and Kubernetes | BLOCKED | Platform supplies reviewed immutable images and Secret references, runs the preflight on the final render and uses the approved release pipeline. Run `kubectl -n nst-events-staging rollout status deployment/nst-api` and repeat for `nst-worker`. Verify health, readiness, authenticated metrics, denied anonymous metrics and rollback. |
| Hosted rehearsal | BLOCKED | QA provisions separate data, identities, origins, provider accounts and analytics. Run `curl -fsS "$STAGE_API/ready"` and repeat the [rehearsal journeys](tekron-operations.md#run-the-interactive-rehearsal) in the normal dashboard with two designated testers. No tagged console on a public service. |
| Identity | BLOCKED | Identity owner registers the exact HTTPS callback. Open `$STAGE_API/auth/google` in a private browser. Verify consent, return to the original booking, refresh, logout, account switch and cookie attributes with approved test users. |
| Settlement | BLOCKED | Finance and gateway owner supply test-mode Razorpay keys, signed callback and two sandbox bookings. Capture one, cancel one, observe a processed full refund and compare provider records with `psql -X -v ON_ERROR_STOP=1 -f docs/tekron-payment-reconciliation.sql` under the reporting profile. Require one settlement, no duplicate dispatch and no seat revival. |
| SES | BLOCKED | Communications owner uses a sandbox sender and controlled recipients only. Run `aws sesv2 get-account --region "$AWS_REGION"` in the sandbox profile. Exercise acceptance, bounce, complaint, stale and uncertain outcomes. Match receipts and suppression records. |
| Backup recovery | BLOCKED | Database owner checks `aws rds describe-db-instances --db-instance-identifier "$SOURCE" --query 'DBInstances[0].LatestRestorableTime'`. With explicit recovery authorization run `aws rds restore-db-instance-to-point-in-time --source-db-instance-identifier "$SOURCE" --target-db-instance-identifier "$ISOLATED_RESTORE" --restore-time "$RESTORE_TIME" --db-subnet-group-name "$PRIVATE_SUBNET_GROUP" --vpc-security-group-ids "$ISOLATED_SG" --no-publicly-accessible`. Keep outbound jobs disabled. Validate counts, receipts, permissions and measured RPO/RTO against approved targets. |
| Android and iOS | BLOCKED | Mobile QA installs approved staging builds on physical devices. Repeat consent, team, checkout, QR rotation and scan, offline recovery, background snapshots, screen recording, revoked certificate and account switch. Record OS and build IDs and observed behavior. |
| Representative load | NOT TESTED | SRE provisions a representative isolated clone and approved synthetic fixtures. With a local tunnel to that clone and explicit test budget run `RAMP_UP=30s HOLD=2m RAMP_DOWN=30s tests/load/scripts/tekron-smoke.sh "$NEW_PRIVATE_RESULTS"`. Size users and VUs to the approved plan. Record steady-state queue age, resource peaks, provider isolation, pool wait, SSE continuity and recovery before sizing. |
| Independent security | BLOCKED | Institutional security owner reviews the release, database functions, permissions, pooled identity handling and deployment controls. Require written clearance. |
| Operational approval | BLOCKED | Fest lead, finance and communications sign the lifecycle decisions above, the dispatch hold procedure and the escalation roster. |

**Decision remains NOT READY.** Controlled staging depends on resolved configuration, isolation and owner authorization. No launch or capacity approval is implied by the local results.
