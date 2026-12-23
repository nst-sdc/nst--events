# Tekron 3.0 follow-up engineering report

**December 20, 2026 · NOT READY for production**

This report updates the [original release review](tekron-readiness.md). The local fixes are ready for a controlled staging rehearsal. Production activation still depends on evidence from the payment, identity, communications, platform and event operations owners. No live provider, institutional account, production database or deployed service was used.

## A. Scope and repository state

All work stayed on `tekron` at `c6f81ef`, tracking `origin/main`. No switch, reset, staging, commit, merge or push. Local worktree inventories are not part of the release documentation. The follow-up began with 155 short status lines and finished with 172. All 215 previously dirty files remain, including 36 edited in this pass. Another 17 paths changed or were created. The two migrations bring the total to 200. No earlier migration was edited.

## B. Findings and fixes

| Priority | Confirmed finding | Disposition and regression evidence |
|---|---|---|
| P0 | Paid launch and restore evidence remain unavailable. | Keep production activation blocked. See section G. No new live financial claims. |
| P1 | A newly typed organisation failed profile creation under the app role. The old fixture always selected an existing organisation. | The API now uses a narrowly granted database routine. A signed-in active user can create a normalized name or reuse a visible canonical organisation. The local browser rehearsal reproduces onboarding for two people. |
| P1 | One worker pass could leave a fixture untouched with 25 older due jobs. Empty-queue runs alone missed this. | Reproduced before the fix. Database time now determines due work. The acceptance test adds a backlog and allows up to eight bounded passes, then checks each target's state and attempts. Twenty consecutive runs passed. The earlier filtered log cannot establish whether this explains the original failure. |
| P1 | Reminder, start, cancellation, result and certificate workflows lacked complete producers and templates. Schedule enqueue errors could be ignored. | Added five categories and venue-only handling. Lifecycle, replay, rescheduling, cancellation, withdrawal, revocation, category, recipient and link assertions run with PostgreSQL and a fake mailer. The existing durable jobs and delivery leases remain in use. |
| P1 | Prisma omitted nine tables, withdrawal status, certificate and handover fields, indexes, defaults and referential actions. The sqlc snapshot was stale. | Reconciled the model to the migrated database. No drop script ran. Normalized the parser snapshot, excluded per-run pg_dump control directives and regenerated sqlc. The CI shadow comparison returned zero drift. A separate dump from the Prisma-deployed database produced the same snapshot. |
| P1 | Twelve Tekron suites attempted fixture writes through the unprivileged direct listener connection in the pooler matrix. | Seeding uses the dedicated admin URL when provided. Handler and worker requests retain restricted roles. Both transaction-pooling modes passed with 34 tests each. |
| P2 | The SSE test classified a timestamp ending in 899915 microseconds as a rolled-back count of 999. It also stopped after a single line. | The test now checks the JSON field and private tag until subsequent committed messages reach the streams. A regression uses the observed heartbeat. Both tests passed ten times each. |
| P2 | Mobile lacked participant actions and a rotating pass. The web PDF anchor omitted bearer authentication. | Added mobile journeys and a server-generated short-lived QR response. Authenticated PDF downloads use the existing refresh-aware wrapper with no-store, reject invalid responses and retire object URLs. Tests include account changes and withdrawal during download. |
| P2 | The QA environment supported scripted tests only. | An opt-in browser console now runs inside a test binary against a disposable database. Anonymous access and repeat use of the launcher are denied. The normal API exposes no QA switch. Hosted QA remains blocked. |
| P3 | Fixed-count migration assertions, stale browser selectors, missing test registration and two-hour load-test sessions caused misleading failures. | Compare the migration manifest and content hashes, verify headings for the actual signed-in fixture, register the browser suite, pin Playwright and use the API's 15-minute lifetime and issuer/audience in load fixtures. |

## C. Contracts and operating choices

- `20261224003200_tekron_lifecycle_notices` adds a partial unique index on lifecycle jobs, transactional triggers, worker scheduling and a delivery eligibility check. There is no historical broadcast. The scheduler scans published events with eligible confirmed attendees in batches of 200. Proposed reminder eligibility starts 60 minutes before an event and ends five minutes before it. Start alerts cover the first ten minutes or until event end. Checked-in attendees are excluded from clock notices. Cancellation includes pending and waitlisted participants. Results target confirmed attendees and certificate messages target their owners. A cancellation notice does not settle a refund.
- `20261224003300_tekron_profile_organisation` preserves existing table policies. The narrow function checks the current principal. The existing selected-organisation path rejects hidden and alias records.
- Production SES delivery requires an explicit HTTPS `WEB_APP_URL`. Review the [rollout and monitoring instructions](tekron-operations.md) before activating email. A provider can accept a message before the worker records completion. That case still requires reconciliation.
- The signed-in mobile Explore panel is gated by application configuration. Browsing, onboarding, consent, solo registration, team creation and joining, waitlisting, status, cancellation, points and certificate status use server APIs. Paid checkout hands off to `EXPO_PUBLIC_WEB_APP_URL` at `/tekron/me` and refreshes server state on return. Without that URL the app gives manual sign-in instructions. No token is placed in the browser URL.
- `GET /v1/me/tickets/{regId}/secret?format=qr` uses the existing ownership and confirmed-registration checks. The response includes `token` and `refreshInMs` with private, no-store caching. The original response remains available for existing clients. The mobile pass requests the rotating value on demand and clears it in the background. No signing secret enters the mobile query cache.
- Local QA requires a private launcher and a synthetic role in a test-only session. The sandbox cannot share seats, queues, attendance, mail recipients or reports with a production database. Operator and fixture activity is attributed in the terminal log. The [runbook](tekron-operations.md) describes limits, cleanup and the separate hosted deployment needed for institutional QA.

## D. Verification

Results below overlap. Repeat and matrix runs are not added to the unique test counts. Local Apple M4, macOS, PostgreSQL 16 with PostGIS, existing CI images, synthetic identities and local providers. Database and browser endpoints were limited to local fixtures. One load run was interrupted by a long host clock jump. A fresh uninterrupted run passed.

| Check | Observed result |
|---|---|
| Go formatting, vet, tagged vet, build, uncached race tests | All passed. 40 packages with tests passed. Database-dependent tests were also run with the isolated services below. |
| Full isolated run | 150 top-level tests in 40 packages passed. No top-level skips or failures. |
| Tekron stress and repeat runs | 55 passes including seven suites repeated three times. Runtime acceptance 20/20. SSE replay and heartbeat 20/20 combined. |
| PgBouncer transaction pooling | 34/34 exec and 34/34 simple protocol, race-enabled. Includes multi-replica checks, concurrency, pool timeouts and preparation of 519 SQL statements. |
| Database | All 200 migrations applied both via ordered SQL and via Prisma deploy. Prisma validation, generation and typecheck passed, 4 schema checks passed, 15 drift checks passed with parity on the repository. pgTAP passed 8 files with 94 assertions. |
| Dashboard | 533/533 in 78 files, typecheck and production build passed. Lint had zero errors and 17 warnings. Four time tests also passed in America/New_York. |
| Mobile and shared | Mobile 500/500 in 40 files, shared 33/33 in five files. Both typechecks passed. Offline Expo exports passed for Android and iOS. |
| Browser | Two Tekron UI checks and three authenticated reload/logout checks passed. The separate 390-pixel-wide isolated console passed 17 actions, access and one-use checks, reminder and result assertions, fake capture and refund. The console was closed and its database discarded. |
| CI and deployment helpers | 11 runner tests, 36 migration checks, eight rollout checks and the development role script passed. Kubernetes operations used mocks. |
| k6 | All six scenarios passed at smoke scale with 16 synthetic users. The mixed profile used eight virtual users and passed 43 checks. Its p95 was 23.34 ms browsing, 15.87 ms registration and 175.36 ms attendance. The five-second SSE holds deliberately end at client timeout. These are local checks of the general platform, not a 10,000-user capacity measurement. |
| Benchmarks | Reminder rendering 1,211 ns/op, 677 B/op and 17 allocations. Ticket verification 3,043 ns/op, 2,088 B/op and 39 allocations. Concurrent verification 1,263 ns/op, 2,136 B/op and 39 allocations. |

### Commands and reproducibility

From the repository root, with the prerequisites in the runbook. The commands below omit output redirection. The interactive command and its browser driver use separate terminals.

```sh
git branch --show-current
git status --short
git diff --check -- apps packages services scripts tests
scripts/tekron-qa.sh --isolated --full
scripts/tekron-qa.sh --isolated --stress
scripts/tekron-qa.sh --isolated --interactive
node tests/e2e/tekron-rehearsal.cjs "$launcher"
pnpm exec playwright test --config tests/e2e/tekron.config.ts --output "$D/playout10"
python3 -B scripts/ci/runner_test.py
node tests/unit/ensure-dev-roles.test.js
bash tests/unit/deploy-rollout.test.sh
KUBECONFIG=/dev/null bash tests/unit/deploy-migration.test.sh
CI_POSTGRES_IMAGE=nst-events-ci-postgres:local DOCKER_DEFAULT_PLATFORM=linux/amd64 bash tests/unit/ci-schema-drift.test.sh
```

The following used temporary isolated runners. `D` was a private temporary directory. The matrix used a copy of the CI compose file with unique container names, temporary loopback ports and a separate project. Existing CI containers were left alone. Each runner supplied its own DSNs. For the auth browser tests a temporary Go build overlay limited the API listener to loopback and a temporary Playwright config launched Next.js on localhost. The test fixtures simulated login without a real identity provider.

```sh
bash "$D/service8" prepare-db
bash "$D/service8" run-pgbouncer-test exec
bash "$D/service8" run-pgbouncer-test simple_protocol
PG_CONTAINER="$name-postgres" bash scripts/ci/pgtap.sh
pnpm exec playwright test --config "$D/auth.config.js" --output "$D/auth-out"

cd services/backend
gofmt -s -w .
go vet ./...
go vet -tags tekronqa,integration ./tests/integration
go test -race -count=1 ./...
go build ./cmd/...
go test -bench=. -benchmem ./internal/modules/mailer ./internal/modules/checkin ./internal/worker
go test -race -p 1 -count=20 -json ./tests/integration -run "^TestTekron66"
DIRECT_DATABASE_URL="$DATABASE_URL" go test -tags=integration -race -count=10 -json ./tests/integration -run '^Test(PhaseHSSEMultiReplica|SSEHeartbeat)'
DATABASE_URL=$DIRECT_DATABASE_URL bash db/generate-schema.sh "$D/regen.sql"
(cd "$D/fullproj/db" && "$D/sqlc" generate)
diff -qr internal/database/sqlc "$D/fullproj/internal/database/sqlc"

cd ../../packages/database
pnpm exec prisma validate
pnpm exec prisma generate
pnpm typecheck
pnpm test:e2e
cd ../shared
pnpm typecheck
pnpm test
cd ../../apps/dashboard
pnpm typecheck
pnpm test
pnpm lint
TZ=America/New_York pnpm exec vitest run tests/tekron-time.test.ts
NEXT_TELEMETRY_DISABLED=1 API_INTERNAL_URL=http://127.0.0.1:43872 NEXT_PUBLIC_API_URL=http://127.0.0.1:43872 pnpm build
cd ../mobile
pnpm typecheck
pnpm test
export EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_PUBLIC_API_URL=https://qa.invalid EXPO_PUBLIC_WEB_APP_URL=https://qa.invalid
pnpm exec expo export --platform android --output-dir "$D/android7"
pnpm exec expo export --platform ios --output-dir "$D/ios7"
```

The k6 runner used the repository seeder in a disposable directory with `LOADTEST_USER_COUNT=16`. The local API used strict issuer validation. The six scenarios ran via `k6 run -q "$f"` for each file in `tests/load/scenarios` with a local base URL, seed outputs, `PROFILE=smoke`, two mixed users per group, two-second ramp up and down, five-second hold, five-second SSE timeout, three browsing, four registration, four attendance and two SSE users in individual runs. The first smoke scenario used two users for six seconds.

## E–H. Outstanding gates and decision

Use the [original 20-category checklist](tekron-readiness.md#f-readiness-by-category) with the following changes. Notifications, mobile journeys and interactive QA **pass locally** within the limits in section D. Both pooler variants and local schema parity pass. Performance has smoke evidence only. The other external gates remain unchanged.

1. **P0, finance and platform.** Verify actual Razorpay sandbox checkout, asynchronous refunds, duplicate or delayed callbacks and uncertain settlement recovery. Upgrade a sanitized production clone and demonstrate restore, rollback and measured recovery objectives before accepting paid registrations.
2. **P1, identity and operations.** Verify Google OAuth, cookie and redirect behavior, production-like SSO restrictions for hosted QA, independent security review, deployment secrets, provider acceptance, alerts and real paging. Run representative load in staging with production pool sizing. No production or destructive load run was attempted.
3. **P1, fest and communications owners.** Approve the reminder windows and recipients, test SES delivery, designate the authorized lifecycle and exception operators, and rehearse the complete publish, postpone, cancellation and refund path. Organizer authority was left unchanged. Database transition tests do not establish a complete organizer workflow.
4. **P2, client owners.** Test signed builds, native login, browser checkout return, push delivery, physical QR scans, accessibility and offline operation on devices. Confirm web checkout is acceptable for launch.
5. **P3, maintainers.** Review the 17 dashboard warnings and five pre-existing end-of-file whitespace findings in AGENTS.md and migration-audit reports. The scoped source diff check passed. Review the generated artifacts and inventory before staging.

**NOT READY for production.** The local pass does not establish provider reliability, restore capability, physical gate readiness or launch-scale throughput.
