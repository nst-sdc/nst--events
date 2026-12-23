# Tekron 3.0 engineering and release review

See the [M5 release checklist](tekron-m5.md) and [staging load plan](tekron-m5-load.md) for the current decision and evidence.

**December 20, 2026 · NOT READY for production**

**[Current findings, rerun counts and release gates](tekron-follow-up.md)** supersede the original run below. The earlier inventory and failure history are retained for comparison.

The January 3 launch should remain gated on an isolated staging rehearsal, verified money movement, recovery evidence and operational sign-off. The fest is January 29–31, 2027 IST. The changes below are local and uncommitted. No institutional or production resource was changed, no provider was paid and no participant was contacted.

## A. Repository state

Work stayed on `tekron` at `c6f81ef`. Its upstream is `origin/main`. No branch switch, merge, reset, staging or commit occurred. Local worktree inventories are not part of the release documentation.

| Snapshot | Modified tracked | Untracked entries | Short status lines |
|---|---:|---:|---:|
| Before | 34 | 99 | 133 |
| After | 37 | 118 | 155 |

All initial status paths remain. A file-level checksum comparison identified 60 previously dirty files edited or formatted and 22 additional paths. The required Go formatting pass also normalized pre-existing unformatted sources. The original 190 migration files were preserved. Stale integration fixtures and expected responses were changed where they conflicted with existing runtime policy. The full working tree still includes substantial pre-existing work. Review the inventory before staging.

Inspected stack versions include Next 16.4.6, Go 1.27.5, chi 5.5.0, pgx 5.9.2, oapi-codegen 2.8.1, sqlc 1.31.1, Prisma 5.22.0, PostgreSQL 16 with PostGIS 3.4 in the CI image, Expo 57.0.34 and React Native 0.86.3. The Go worker uses AWS SDK v2 SESv2. API and worker use separate runtime roles. The dashboard and mobile use shared server business rules.

## B. Findings and disposition

Severity reflects possible impact. “Fixed” means implemented and exercised locally within the stated boundary. An external blocker is a missing verification, not proof that the deployed service fails.

| Severity | Evidence and root cause | Disposition |
|---|---|---|
| P0 | Confirmed. The expired-capture webhook could restore a seat or move the buyer to the waitlist. A second payment could be accepted for an already confirmed registration. The UI interpreted any successful confirmation response as a seat. | Fixed for tested paths. Both capture handlers check the hold and queue a refund for a nonpayable registration. Only a matching PAID response confirms checkout in the browser. |
| P0 | Confirmed. Creation and confirmation performed gateway work in database transactions. A lost response could leave an unknown order outcome. | Fixed locally. Durable receipt before dispatch, separate provider call, locked revalidation and transactional finalization. Unknown outcomes require operator reconciliation. |
| P0 | Confirmed in code and with an asynchronous stand-in. The worker could treat a refund receipt as settlement. | Fixed locally. Razorpay receipts remain pending until a verified processed event. A submitted ID suppresses subsequent dispatch. Mode and gateway must match. Provider behavior and recovery from ambiguous submissions remain blocked. |
| P1 | Confirmed. Stored OPEN state alone allowed registrations outside the time window. A five-user race created one seat while the public event counter stayed at zero because the participant could not update the event. | Fixed. Use a shared effective state and a restricted count recomputation. Added read-only drift detection for existing data. |
| P1 | Confirmed. Staff task updates lacked consistent serialization and stale-version handling. Shift membership checks did not cover every target and attendance mutation. | Fixed for exercised paths. Lock rows, validate active scope and transitions, persist audit changes with the mutation and surface conflicts. Older clients omitting version remain compatible and cannot detect stale edits across requests. |
| P1 | Confirmed. Legitimate gate operations could see no participant row with the application role. A global camera policy also disabled the scanner. | Fixed. Scoped roster and gate operations, guarded undo and swag, restricted same-origin camera policy. Physical device validation remains open. |
| P1 | Confirmed. Staff assignment, payment history, draft publication and public winner names failed under restricted roles. Direct table joins omitted needed rows. | Fixed for tested workflows. Dedicated projections, scoped write policies, attendance locks, linked awards and withdrawal. No general participant table access was granted. |
| P1 | Confirmed. Worker duplicate jobs could claim unfinished email again. Immediate follow-ups were scheduled with the host clock while the claim query used database time. | Added expiring leases, guarded completion, recipient and schedule checks, bounded retries and database time for waitlist continuation. Host clock skew was a plausible contributor to intermittent failures. Its precise contribution was not measured. |
| P1 | Confirmed. A payment test switch could not isolate capacity, communications or reports. | Implemented an off-by-default disposable environment for automated QA. Hosted interactive QA, institutional access control and a full normal/sandbox comparison remain outstanding. |
| P1 | Confirmed. Results UI omitted the required fest ID. Organizer controls exposed event mutations and refunds that the server intentionally denies. The fake checkout sent an empty signature. | Fixed. Load the scoped event list, preserve a view-only editor and allowed timing controls, remove unsupported refund actions, and use a preview for fake orders. Interactive checkout requires a sandbox. |
| P2 | Confirmed. Literal search interpreted wildcard input, and datetime fields used browser-local offsets. | Fixed for gate and payment search, edited schedule fields and worker email formatting. Stable limits are 20 gate matches and 200 payment rows. No new pagination contract was introduced. |
| P2 | Confirmed. Mobile configuration was unused by the participant experience. | Added a session-scoped Explore panel with authenticated fetch, loading, retry, IST schedule, attendance and confirmed ticket code. Config failures default to hidden. Full native journeys remain open. |
| P2 | Confirmed. Several legacy tests used the wrong identity for fixture creation or expected obsolete organizer permissions. | Admin setup is separate from runtime requests. Denial, timing audit, CMS, read-only payment, feedback, handover and withdrawal tests run against PostgreSQL. |
| P3 | Confirmed. Lint warnings, pre-existing whitespace findings and schema snapshot drift remain. | See section G. No unrelated documentation cleanup or wholesale generated snapshot replacement. |

## C. Design and contract decisions

The implementation sequence was to reproduce the baseline, isolate financial and seat invariants, repair staff, gate and worker transactions, then validate interfaces, repeat concurrent tests and document release gates.

| Migration under packages/database/prisma/migrations | Effect |
|---|---|
| 20261224002400_tekron_order_reservations | Owner-scoped outstanding order record with unique registration, receipt and idempotency key. Prisma model added. |
| 20261224002500_tekron_gate_operations | Authorized ticket lookup, literal roster search, stats, admission, swag and reasoned undo. |
| 20261224002600_tekron_registration_window | Shared SQL function for visibility, operator state and absolute opening, closing and ending instants. |
| 20261224002700_tekron_staff_operations | Visible roster phone, event leadership, read-only payment projection and gate assignment. |
| 20261224002800_tekron_result_publication | Scoped draft and release policies, restricted handover columns, attendee projection, points and certificates. |
| 20261224002900_tekron_public_results | Display names for published results in a published fest with a published or ended event. |
| 20261224003000_tekron_result_attendance_lock | Lock relevant registrations in stable order before publication rechecks attendance. Undo uses the same registration lock. |
| 20261224003100_tekron_registration_counter | Recompute the confirmed total for the authorized registration's fest event. No caller-supplied count. |

**Business assumptions.** OPEN is an operator prerequisite. The time window includes its start and excludes its end. A SCHEDULED event needs an explicit opening action. Staff timings use Asia/Kolkata and transport absolute instants. Organizer content and lifecycle routes remain forbidden. Authorized SRC and department heads can change timings and publish scoped results. A late capture never restores a seat. The public leaderboard reflects eligible published events. Confirm those choices with fest operations.

**API and client behavior.** Existing paths remain. Tasks accept an optional version, the dashboard sends it and reloads conflicts. Undo requires a trimmed 3–500 character reason. The order path can return 502 ORDER_UNCERTAIN and a later 409 ORDER_PENDING. The client must consult payment status before another attempt. REFUND_PENDING is not a confirmed registration. The existing 30-second registration-bound QR token and two-step tolerance remain. The gate validates the token in Go and serializes admission in SQL. Secret rotation during an active fest was not rehearsed.

**Defensive controls.** The signed webhook is parsed before the system transaction. The role value is a constant set with transaction-local scope. The request supplies no role selection. Duplicate delivery checks use the locked payment row. Integration tests exercised signature rejection and duplicate delivery. An explicit pooled-connection reuse test for the role setting was not run. Newly added privileged functions have fixed search paths, qualified objects and restricted execution. Execution assumes a trusted migration owner. No RLS disablement was used. The results migration narrows table updates to handover fields, so test old binaries during rollback.

**Delivery and isolation.** The existing jobs and email_deliveries records form a durable queue and delivery ledger. A separate outbox would duplicate that path. Job claims are bounded at 20, stale jobs recover after five minutes, and the five-attempt limit and capped exponential retry delay apply. An email send lease lasts two minutes and the provider call has a 15-second deadline. A crash after provider acceptance and before persistence still permits duplicate delivery. See [rehearsal, environment reference, alert rules and rollback](tekron-operations.md).

## D. Verification

Local Apple M4, Darwin arm64, Docker's amd64 PostgreSQL CI image, disposable tmpfs databases, fake payment and delivery dependencies. Runtime identity checks reported both nst_app and nst_worker as nonsuperuser with no BYPASSRLS. Fixtures used a separate direct connection. The full DB run used one package at a time to avoid interference from shared queues. The suite counts below overlap and must not be added together.

| Check | Observed result |
|---|---|
| Baseline | 190 migrations and 12 Tekron integration suites passed. Expanded coverage subsequently exposed failures. |
| Final database | All 198 ordered SQL migrations applied to fresh databases. Prisma schema validation passed. A fresh sqlc generation from the updated checked-in schema matched the generated directory. Reconciliation SQL executed in a read-only transaction on the disposable schema. |
| Go formatting, vet and API/worker builds | Passed. Race run without database variables reported 40 packages passing and 7 without test files. DB-dependent skips in that run are covered separately below. |
| Full live PostgreSQL race run | 148 top-level tests passed, 0 failed, 0 test skips. 40 packages passed. Seven packages had no test files. Integration package reported 10.500s. |
| Isolated QA and repeated workload | 12 Tekron suites and 21 additional package tests passed. Six suites repeated three times passed 18/18. First clean run of the final script reported 10.284s for the Tekron package and 18.129s for the repetitions. |
| Dashboard | 532 passed in 78 files. Typecheck, lint and production build exited successfully. Lint retained 17 warnings. Four timezone tests passed with America/New_York as the host zone. |
| Browser | Two Playwright tests passed using a loopback read-only fixture and Next development server. Guest discovery and no seat mutation, plus scanner permissions policy. No camera hardware or OAuth provider used. |
| Mobile | 495 passed in 40 files. Typecheck and offline Expo Android and iOS JS/asset exports passed. Signed native builds, real device login, QR and store testing were not performed. |
| Git checks | Scoped diff whitespace check passed. Repository-wide diff check still flags trailing blank lines in AGENTS.md and the pre-existing phase M, Q, R and S1 reports. |

**Failure history.** The earlier full DB run had six module failures. Separate fixture roles and production-policy assertions exposed real failures in staff and results workflows. A later six-repeat experiment had 30 passes and six failures, with four waitlist drains stopping at 20 and two fixtures colliding with a randomly selected seat winner. The test now seeds its refund in another event. Immediate waitlist chaining uses the database clock. An intervening run also failed TestTekron66DirectRuntimeAcceptance once. Its filtered log did not preserve the failing assertion. Keep that intermittent result under observation. Earlier dashboard runs caught an ambiguous PAID selector and a React effect lint error. Both were corrected before the final runs.

**Workload.** Five distinct users raced for one seat through two application connections. The test requires one creation, four conflicts, one counted seat and one displayed registration. Other cases include eight concurrent webhook deliveries, eight simultaneous scans, competing task updates and attendance calls, ten cancellation/confirmation races, 25 FIFO promotions in batches of 20 and five, and 50 queued emails with 25 distinct keys and one send per key. Tests simulate expired leases, final-attempt jobs, unknown kinds, gateway timeout, mismatches and a provider returning only a refund receipt. A second database connection acquired the registration row with NOWAIT during the gateway stand-in. These are bounded correctness checks. They do not establish launch throughput or tail latency.

**Microbenchmarks.** QR verification measured 1,930 ns/op and 2,088 B/op serially, 1,080 ns/op and 2,136 B/op in the parallel benchmark, both 39 allocations/op. The figures exclude network, database, camera and HTTP work. Timing on this workstation varied across runs. These numbers are unsuitable as a service-level objective.

### Commands used for verification

The commands below identify the test invocations, with temporary directories represented by shell variables. Dynamic database connection strings, runner IDs and credentials are omitted. The isolated runner contains the actual provisioning and cleanup steps. The full package run and the schema dump used the same private setup with their respective commands substituted for the test body. Never direct fixture tests at a shared database.

```sh
git branch --show-current
git status --short --branch
git status --short
git ls-files -mo --exclude-standard -z | xargs -0 shasum
git diff --check
git diff --check -- apps packages services
bash -n scripts/tekron-qa.sh
scripts/tekron-qa.sh --isolated
scripts/tekron-qa.sh --isolated --stress
DATABASE_URL=postgresql://localhost/tekron_qa pnpm --filter @nst/database exec prisma validate

cd services/backend
gofmt -s -w .
go vet ./...
go test -race -count=1 ./...
go build ./cmd/...
go test -bench=. -benchmem ./internal/modules/checkin
# Only in the disposable runner
go test -race -count=1 -v ./tests/integration -run '^TestTekron'
go test -race -p 1 -count=1 -json ./internal/modules/{fest,payment,tekronreg,tekronresults} ./internal/worker
go test -race -p 1 -count=6 -json ./tests/integration -run '^TestTekron(M2Concurrent|M2Registration|M1Payment|M1Critical|12Staff|13Staff)'
go test -race -p 1 -timeout 100s -count=1 -json ./...
DATABASE_URL=$DIRECT_DATABASE_URL bash db/generate-schema.sh "$D/schema.sql"
cp db/schema.sql "$D/proj/db"
(cd "$D/proj/db" && "$D/sqlc" generate)
diff -qr internal/database/sqlc "$D/proj/internal/database/sqlc"
{ echo 'BEGIN READ ONLY;'; cat ../../docs/tekron-payment-reconciliation.sql; echo 'COMMIT;'; } | sql

cd ../../apps/dashboard
pnpm typecheck
pnpm test
pnpm lint
TZ=America/New_York pnpm exec vitest run tests/tekron-time.test.ts
pnpm exec vitest run tests/tekron-{results,payments,event-management}.test.tsx
pnpm exec vitest run tests/tekron-payments.test.tsx
NEXT_TELEMETRY_DISABLED=1 API_INTERNAL_URL=http://127.0.0.1:43872 NEXT_PUBLIC_API_URL=http://127.0.0.1:43872 pnpm build
cd ../..
# NODE_PATH selected the existing local Playwright installation
node "$NODE_PATH/@playwright/test/cli.js" test --config tests/e2e/tekron.config.ts --output "$D/playout"

cd apps/mobile
pnpm typecheck
pnpm test
EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_PUBLIC_API_URL=https://qa.invalid pnpm exec expo export --platform android --output-dir "$D/android"
EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_PUBLIC_API_URL=https://qa.invalid pnpm exec expo export --platform ios --output-dir "$D/ios"
```

The second independent run of the final isolated stress command also passed all 51 executions. Its Tekron package and repeated workload reported 10.621s and 18.469s. No QA cluster was retained. The test runner's `sql` function invokes psql in the disposable container with ON_ERROR_STOP. The schema-generation workspace copied the existing queries, sqlc configuration and output directory layout. This validated sqlc consistency, not a complete drift-free Prisma deployment.

## E. Infrastructure gates

The handover reported the access issues below. Cloud permissions and remote TLS state were not independently rechecked. No staging logins, payment requests, mail deliveries, restores or deployments took place.

| Owner | Missing evidence or access | Required action |
|---|---|---|
| Cloud and email | Reported bedrock-dev SES denial. No validated staging sender and delivery identity. | Supply a scoped workload role with ses:SendEmail for the verified identity in the selected region. Verify the sender and a consenting sandbox recipient, exercise all six mail categories, bounces and retries, and confirm production sending eligibility. |
| Cluster operations | Reported Rancher TLS CA failure at rancher.nstsdc.org. No verified staging deployment context. | Repair the trusted CA chain and issue a namespace-scoped staging context. Confirm TLS verification, RBAC, ingress, service probes, secrets and image digests. Do not turn off certificate verification. |
| Infrastructure owner | Terraform unavailable locally. Staging RDS and recovery evidence absent. | Provide the approved IaC runner, project, state access and reviewed plan. Confirm snapshots and PITR with describe and restore-to-point-in-time permissions, KMS access and an isolated restore target. Record measured recovery and reconciliation. |
| Finance and gateway owner | Razorpay sandbox key pair, signing secret and registered HTTPS webhook destination absent. | Provision sandbox-only configuration outside production. Run checkout, replay, cancellation, late settlement, refund success, failure, partial and timeout reconciliation. Verify settlement identifiers and audit entries with finance. |
| Identity and DNS | No verified HTTPS staging domain and Google callback client. | Register the exact API callback and browser origin. Test guest return, profile completion, role mapping, denied campus actions, refresh, logout and cookie behavior on deployed hosts. |
| Mobile and operations | No signed device build or provider-backed Expo acceptance. | Provision internal distribution and test users. Validate login, account change, offline retry, ticket presentation, push receipts and invalid-token retirement on devices. |

## F. Readiness by category

PASS refers to the tested local boundary. BLOCKED requires a missing external dependency. FAIL denotes a known gap in the requested release scope. NOT TESTED means the full assessment was not performed.

| Category | Status | Evidence or release gate |
|---|---|---|
| Authentication | BLOCKED | Local login, refresh and return paths exercised. Real Google redirect and cookies require staging. |
| Authorization | PASS | Runtime handler tests include scoped staff, participant and denied operations. |
| Database and RLS | PASS | Fresh migration chain, direct setup and distinct runtime roles passed. Production ownership and upgrading existing data remain gates. |
| Registration | PASS | Intent expiry, state, capacity, counter and individual flows tested. |
| Team registration | PASS | Team creation, code join, limits and confirmation exercised locally. |
| Payments | BLOCKED | Fake gateway and SDK stand-in only. |
| Refunds | BLOCKED | Asynchronous receipt and signed local events tested. Provider settlement unverified. |
| Waitlists | PASS | FIFO, ended event, duplicate and chained batch checks passed twice after changes. |
| QR check-in | PASS | Token window, role checks, concurrent scans, undo, swag and policy header covered locally. Device test pending. |
| Staff operations | PASS | Task, attendance, delegation and timing tests succeeded within the allowed role policy. |
| Incident management | PASS | Critical incident escalation to SRC and queue routing verified. |
| Notifications | FAIL | Six transactional categories available. Full reminder, start, cancellation and result/certificate lifecycle coverage is missing. SES blocked. |
| Event lifecycle | FAIL | Registration boundaries and scoped timing changes pass. No verified full organizer publish, postpone and cancel journey. |
| Frontend | PASS | Production compilation, typecheck, lint, component tests and two browser checks. Full provider journeys outstanding. |
| Mobile | FAIL | Functional participant foundation and both exports. Full native event, registration, payment and rotating QR journeys incomplete. |
| QA isolation | PASS | Scripted disposable environment only. Interactive QA during live operations remains unprovisioned. |
| Security | NOT TESTED | Defensive implementation and functional role tests only. No independent adversarial assessment or security sign-off. |
| Performance | NOT TESTED | Local bounded races and microbenchmarks do not establish launch-scale capacity. |
| Backups and recovery | BLOCKED | No isolated RDS restore or measured RPO/RTO. |
| Deployment and observability | BLOCKED | Source manifests, health endpoints and alert definitions reviewed. Cluster, paging and rollback unverified. |

## G. Prioritized remaining work

1. **P0, release owner and finance.** Complete every payment and recovery gate in section E before paid registration. Pause paid activation until stale receipts, mismatch handling, duplicate refund dispatch, pending and failed refunds can be resolved against the provider. The diagnostics are read-only. No automatic repair of uncertain transactions was implemented. Confirm the provider's idempotency behavior if a process dies before saving the receipt.
2. **P0, data and platform owners.** Rehearse upgrading a representative sanitized clone with Prisma and the actual migration owner. Review new privileged functions and reduced grants, inspect historical counter differences, and verify old-binary rollback and point-in-time recovery. The count function reconciles changed events only. Do not bulk-rewrite existing totals without a reviewed plan.
3. **P1, identity and release owners.** Complete Google, HTTPS, staging origin, role and session checks. Obtain independent security sign-off for the deployment, including file handling, operator access, webhook lifecycle, privacy, logs, cookie and browser policy. Confirm transaction-local role cleanup with the actual connection pooler. Do not infer security assurance from race or functional tests.
4. **P1, fest operations.** Name the authorized operator for event creation, publishing, closing, postponement, cancellation and refund exceptions. Approve the manual opening rule and practice the complete lifecycle including a paid team and waitlist. Retain existing authorization until that decision is made. Verify critical incident escalation with an on-duty responder.
5. **P1, communications.** Decide the audience and delivery schedule for event reminders, start, cancellation, results and certificates. Add missing producers and templates with per-recipient deduplication, suppress stale sends and verify them in an isolated sink. Confirm schedule emails and environment-specific links before enabling real delivery. Test provider acceptance followed by worker termination.
6. **P1, platform and QA.** Provision interactive isolation as described in the runbook. Exercise the complete browser-to-API lifecycle with independent data and normal production-like authorization. Restrict access to the runner and retain attribution outside the database. Never enable QA using a shared production payment switch.
7. **P1, reliability.** Run the representative staging load plan in the runbook with database timeouts, actual pool saturation, restart during provider work, gateway latency and two replicas. Monitor clock synchronization. Capture redacted assertion details on any repeat of the isolated runtime acceptance failure. Verify queue alerts, database alarms, request correlation and on-call escalation. A two-connection test does not size the production pool.
8. **P1, event-day staff.** Validate physical cameras over HTTPS, device clock tolerance, ticket replacement, replay handling and offline operating procedures. Verify concurrent publication and undo on staging, team awards, certificate delivery and withdrawal, and payment totals after recovery.
9. **P2, client teams.** Confirm whether native registration, checkout and a rotating QR are launch requirements. Complete the chosen native scope and run device tests. Exercise keyboard, screen reader, narrow viewport, loading and offline states across staff consoles, CMS and participant flows. Confirm search limits and add pagination if operators need larger rosters. Verify the API specification covers new conflict responses and optional version fields.
10. **P3, maintainers.** Reconcile the older schema snapshot with the migration authority in a dedicated review, address 17 lint warnings and clean the five pre-existing documentation whitespace findings with their owners. Keep the Playwright dependency and browser version reproducible in CI. Local execution used the cached installation.

## H. Launch decision

**NOT READY.** The next milestone is a controlled staging rehearsal after the access gates are resolved. Reassess the January 3 launch only after recording owner sign-off on payments, restore, identity, event operations, notification delivery, workload limits and the rollback drill. The mobile scope needs an explicit release decision.
