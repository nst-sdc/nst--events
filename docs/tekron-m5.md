# Tekron 3.0 M5 release report

**NOT READY for production.** The next step is institutional staging verification. Local tests, migration rehearsal, image builds and offline release checks passed. No live environment, institution account, provider, registry push or deployment was used. Independent database security assessment remains outstanding.

The branch stayed on `tekron` tracking `origin/main` at `c6f81ef0be7629c9084406f6eecce0bacbc910e5`. Local worktree inventories are not part of the release documentation. No path was discarded and nothing was staged or committed. The [M4 report](tekron-m4.md) remains historical evidence. Follow the [operations runbook](tekron-operations.md) for queue holds and operator recovery.

## Findings and changes

| Priority | Evidence and disposition |
|---|---|
| P1 release gate | **BLOCKED** pending institutional database review. All 200 migration files matched the approved local fingerprint and ran on disposable databases. Existing policy, cross-principal isolation, role cleanup and signed webhook regressions passed. No new privilege defect was established by these checks. The adversarial privilege-escalation review of every policy, grant, and privileged function was **NOT TESTED**. No migration, RLS rule, grant, runtime permission or authentication handler changed. |
| P1 staging configuration | **PASS locally**. M4 checked 17 baseline inputs. The worker requires an Expo access token. The API uses a direct database connection for listeners behind transaction pooling. Mobile release sign-in also needs an explicit web audience and iOS client. Added all four to the staging checklist to avoid relying on defaults. A blank, correctly rendered staging check returns exit 2 with 21 missing names. These are missing from the isolated run. The actual institutional store was not queried. |
| P2 API | **PASS**. All 110 Redocly warnings were missing operation IDs. Added 110 unique IDs following the existing method and path naming convention. Kept all 187 existing IDs, 249 paths, 297 operations and previous response codes. Redocly 2.87.0 now reports zero warnings and zero errors without rule changes. |
| P2 contracts | **PASS**. Corrected public and optional authentication declarations, modeled both signed webhook header alternatives, duplicate acknowledgements and payment verification failure. Added app configuration, intent payloads, gate input and receipt, swag registration ID, search and undo parameters, and missing ticket and certificate errors including revocation. Added an embedded-spec regression and regenerated both clients. Existing wire formats are unchanged. Generated TS operations that formerly omitted mandatory inputs now require the data the handler already expects. Recompile third-party consumers before release. |
| P2 release artifacts | **PASS locally**. The existing deploy workflow replaces commit-sha tags but its image publisher omitted the revision build argument. It now passes the triggering SHA to each image. Added the migration image revision label and removed unused linker assignments to nonexistent variables from the Go builders. Provided the production mobile web handoff origin for OTA builds. Added an offline renderer, CI checks and verification of consistent release tags, services, listener ports and replica configuration. No CI job was triggered. |
| P2 compatibility | **PASS for available revisions**. Both archived generations started against the current migrated schema. **BLOCKED** for the exact deployed Tekron versions, provider acceptance and rolling transitions. Keep M4's drain-before-replacement rule. Never replay ambiguous submissions. |
| P3 repository | Scoped whitespace checks passed. The same five existing final blank lines in AGENTS.md and Phase M, Q, R and S1 Markdown reports remain untouched. |

### Database evidence and compatibility limits

* At the time of M5, the migration count and fingerprint recorded in scripts/tekron-migrations.sha256 were `200 8d96dc3fb1d1d49cd21be0ba21179d9e5409c0b123dced82c3059c1954489e19`. No applied migration changed. Ordered SQL, fresh Prisma deployment and the checked-in normalized public schema agree at SHA-256 `62baa9d59e1e940739ad60237bec9ae6570ead5ebb2f5780a1cab688ff85f829`. Normalization omits owners, ACLs and migration bookkeeping. Schema equality cannot establish permission correctness.
* The pooled webhook regression observed the same PostgreSQL backend after a signed commit and rollback. The subsequent participant transaction had no privileged setting and no visibility of the foreign fixture payment. The worker used its own role without inherited identity. Both transaction-pool query modes passed. Independent assessment and written sign-off remain required.
* Built two source archives without switching branches. `4b6b814` predates the later database URL handling changes. `c6f81ef` is the last committed application baseline. Both predate the uncommitted Tekron implementation. For each revision the business-domain, registration/waitlist and worker integration cases passed with the current 200 migrations. The local migration container also applied 200 migrations on a new tmpfs database. Ran the archived Linux binaries sequentially in today's runtime images, followed by the current images, sharing only the isolated database's network namespace with external networking disabled. All six processes returned successful health, readiness and authenticated metrics responses. The local test used direct PostgreSQL URLs without a Prisma schema parameter.
* This verifies startup and selected existing paths. It cannot establish historical Tekron worker behavior for migration 032 lifecycle jobs, migration 033 organization writes, uncertain dispatches or mixed-version ordering. Platform must identify the exact deployed artifacts and demonstrate forward and rollback behavior on an isolated clone. Keep webhook intake available, pause paid registration, drain old consumers, migrate once and start compatible workers only. Require finance approval for ambiguous outcomes.

## Regression results

These counts overlap. Full database packages ran serially. Independent runners used separate disposable clusters. No failing test was retried to obtain a pass.

| Local gate | Result |
|---|---|
| Go formatting, vet and tagged vet | PASS |
| Go race and builds | PASS, 40 test packages. API and worker built for the host and Linux amd64. |
| Isolated PostgreSQL | PASS, 152 top-level tests in 40 packages, zero failures or top-level skips. Stress 56 and profiles 15 additional invocations. |
| PgBouncer and pgTAP | PASS, 34 exec and 34 simple_protocol tests. Eight pgTAP files and 94 assertions passed. |
| Prisma and sqlc | PASS, validation, typecheck, four database tests, 15 schema drift tests, 14 identical Prisma client files after regeneration and zero sqlc output differences. |
| OpenAPI and shared | PASS, Redocly clean, repeat generation identical for Go and TS. Shared typecheck and 33 tests. |
| Dashboard | PASS, typecheck, 534 tests, four additional timezone checks, lint clean, production build. |
| Mobile | PASS, typecheck, 515 tests and Android and iOS bundle exports using synthetic origins. No physical-device or store build evidence. |
| Browser and QA | PASS, two Tekron Playwright cases, three fixture-backed auth cases, 17 interactive actions, single-use launcher and TERM cleanup. |
| Tooling | PASS, 39 registered suites accounted for, 11 runner tests, 7 role helper tests, 8 rollout tests, 36 migration helper tests, 10 preflight tests, ShellCheck on the renderer and actionlint. |
| Images | PASS, locally loaded API, worker and migration images built from the pinned Dockerfiles. Verified the nonroot API and worker binaries extracted from the images against both synthetic overlays. |
| Load | PASS at smoke scale only, six scenarios and 180 successful checks. See the [staging plan](tekron-m5-load.md). |

Selected output from `go test -race -count=1 ./...` follows.

```text
ok   github.com/nst-sdc/nst--events/services/backend/internal/http/openapi     1.949s
ok   github.com/nst-sdc/nst--events/services/backend/internal/modules/payment  1.314s
ok   github.com/nst-sdc/nst--events/services/backend/internal/worker           1.399s
ok   github.com/nst-sdc/nst--events/services/backend/tests/integration         1.324s
```

The reminder, ticket verification and concurrent verification benchmarks measured 1,574, 3,402 and 1,714 ns/op respectively with 17, 39 and 39 allocations. Local measurements overlap other builds and provide no release target.

### Verification commands

The [M4 command record](tekron-m4.md#command-record) describes the temporary cluster and browser harnesses. All test settings were generated locally. The M5 runs used fresh isolated databases, no live provider configuration and private temporary output. The following are the principal commands, with temporary output paths abbreviated.

```sh
git status --short --branch
git ls-files -mo --exclude-standard -z | xargs -0 shasum
(cd services/backend && make lint-openapi && make generate-api)
(cd services/backend && make generate-api && shasum -c "$D/m5/genhash")
(cd services/backend && gofmt -s -w . && go vet ./... && go vet -tags tekronqa,integration ./tests/integration && go test -race -count=1 ./... && go build ./cmd/...)
(cd services/backend && go test -bench=. -benchmem ./internal/modules/mailer ./internal/modules/checkin ./internal/worker)
(cd services/backend && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$D/m5/bin/" ./cmd/...)
scripts/tekron-qa.sh --isolated --full
scripts/tekron-qa.sh --isolated --stress
scripts/tekron-qa.sh --isolated --profiles
scripts/tekron-qa.sh --isolated --interactive
node tests/e2e/tekron-rehearsal.cjs "$launcher"
bash "$D/dbmatrix"
bash "$D/schema7" --isolated
bash "$D/regensql" --isolated
cmp services/backend/db/schema.sql "$D/regen.sql"
cmp "$D/m5/ci-normal" "$D/regen.sql"
diff -qr services/backend/internal/database/sqlc "$D/fullproj/internal/database/sqlc"
(cd packages/shared && pnpm typecheck && pnpm test)
(cd apps/dashboard && pnpm typecheck && pnpm test && pnpm lint)
(cd apps/dashboard && TZ=America/New_York pnpm exec vitest run tests/tekron-time.test.ts)
(cd apps/dashboard && NEXT_TELEMETRY_DISABLED=1 API_INTERNAL_URL=http://127.0.0.1:43872 NEXT_PUBLIC_API_URL=http://127.0.0.1:43872 pnpm build)
pnpm exec playwright test --config tests/e2e/tekron.config.ts --output "$D/playout25"
bash "$D/authfinal" --isolated
(cd apps/mobile && pnpm typecheck && pnpm test)
(cd apps/mobile && export EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_PUBLIC_API_URL=https://qa.invalid EXPO_PUBLIC_WEB_APP_URL=https://qa.invalid && pnpm exec expo export --platform android --output-dir "$D/android25" && pnpm exec expo export --platform ios --output-dir "$D/ios25")
python3 -B scripts/ci/runner.py --verify-registry
python3 -B scripts/ci/runner_test.py
node tests/unit/ensure-dev-roles.test.js
KUBECONFIG=/dev/null bash tests/unit/deploy-rollout.test.sh
KUBECONFIG=/dev/null bash tests/unit/deploy-migration.test.sh
CI_POSTGRES_IMAGE=nst-events-ci-postgres:local DOCKER_DEFAULT_PLATFORM=linux/amd64 bash tests/unit/ci-schema-drift.test.sh
bash scripts/ci/validate-workflows.sh
shellcheck scripts/render-tekron-release.sh
KUBECONFIG=/dev/null "$D/pref/bin/python" -B -m unittest scripts/ci/tekron_preflight_test.py
bash "$D/m5/loadrun" --isolated
```

Image builds used `docker buildx build --load --platform linux/amd64 --build-arg GIT_COMMIT=local-worktree` with separate private iidfiles and the three docker/Dockerfile.go-api, docker/Dockerfile.go-worker and docker/Dockerfile.migrate definitions. A temporary allowlisted build context contained backend sources, workspace manifests and migrations. No release tag was assigned. The archived suite command was `PGX_EXEC_MODE=exec go test -tags=integration -race -count=1 -v ./tests/integration -run '^TestPhase(EBusiness|FRegistrations|GWorker)'` from each archive.

## Staging inputs and promotion checklist

An empty staging preflight lists these 21 baseline names. Values belong in separate protected service and build environments. Never distribute the aggregate validation environment to clients or to both services.

| Owner | Baseline settings |
|---|---|
| Database | DATABASE_URL, WORKER_DATABASE_URL, DIRECT_DATABASE_URL |
| Platform | JWT_SECRET, COOKIE_SECRET, AUTH_EVENTS_IP_PEPPER, METRICS_TOKEN, WEB_APP_URL, ALLOWED_ORIGINS |
| Identity | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL |
| Web | NEXT_PUBLIC_API_URL, API_INTERNAL_URL |
| Mobile and push | EXPO_PUBLIC_API_URL, EXPO_PUBLIC_WEB_APP_URL, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID, EXPO_ACCESS_TOKEN |
| Finance and communications | PAYMENTS_MODE, EMAIL_MODE |

The staging check expects separate application and worker users on the same TLS pool, a distinct direct application listener endpoint for the same database name, explicit HTTPS origins, matching mobile and server OAuth audiences, and an iOS client. Verify Android signing and client registration separately. Keep the migration role separate. Test payments require the sandbox key ID, key secret and webhook secret. SES requires AWS_REGION and AWS_SES_FROM_EMAIL plus external workload identity. Begin with payments off, noop mail and controlled push egress. Use only approved provider sandboxes during institutional acceptance.

Run on the exact reviewed release checkout with a verified image tuple. Set RELEASE_SHA explicitly to the full published commit tag. Supply the packaged Go commands as api and worker in the private binary directory.

```sh
umask 077
scripts/render-tekron-release.sh staging "$RELEASE_SHA" >"$PRIVATE_DIR/staging.yaml"
python3 -B scripts/tekron_preflight.py staging "$PRIVATE_DIR/staging.yaml" "$BINARY_DIR" --revision "$RELEASE_SHA"
```

Local render tests used the real HEAD identifier solely to check substitution. HEAD does not include the dirty worktree. Neither GHCR availability nor image provenance was asserted. The two base Deployment markers are template inputs. The renderer resolves both or fails. Both overlays matched the existing workflow substitution byte for byte. The migration image is supplied separately to the lease-controlled migration job with the same revision. Never apply the migration template directly. For an externally verified digest pair omit --revision and validate the registry provenance of each digest separately. Exit 2 indicates missing inputs alone, 1 indicates invalid inputs and 0 indicates offline configuration success only.

## Fest leadership decisions

| Decision | Behavior today | Required decision and owner |
|---|---|---|
| Creation, editing, publishing, unpublishing and ending | Staff mutations return 403 for all organizer roles. Publishing results uses separate authority. | Fest director identifies the content owner, approval sequence, permitted state changes and emergency rollback authority. |
| Timing and postponement | SRC_2YR and SRC_1YR can edit timings across the fest. HEAD can edit in their department. SUBHEAD and VOLUNTEER cannot. There is no distinct postpone transition. | Programme lead defines maximum changes, capacity and cutoff treatment, required reason, consent and communication deadlines. |
| Cancellation | Staff cancel is denied. A cancellation visibility transition can queue messages to registered, pending and waitlisted participants. It does not settle payments or automatically unwind all related records. | Fest director and finance agree on who can cancel, when to freeze sales and promotions, how to handle teams, waitlists, late captures, certificates and notices. |
| Refunds and exceptions | Manual staff refund is denied. Eligible participant cancellations may queue a refund. An accepted refund awaits settlement. | Finance names two reviewers for exceptions if dual control is adopted, decides fees and cutoffs, owns receipt matching and signs off unresolved submissions. |
| Organizer delegation | Event timing, result publishing, volunteer appointments and check-in use distinct capabilities. Role labels do not convey platform administration. | Operations ratifies department boundaries, delegated SUBHEAD duties, temporary access expiry, escalation and the audit owner. |
| Communications | Reminders stop five minutes before start. Start notices end at ten minutes or event end. Stale jobs can be skipped. | Communications approves missed-window handling, withdrawals and individual disposition of uncertain mail. |

No new organizer authority was introduced. Record each decision with approver, effective date and affected events.

## Remaining launch gates

**BLOCKED** for platform release provenance and Kubernetes rollout, institutional hosted QA, the exact deployed rollback pair, Google OAuth, Razorpay settlement and reconciliation, SES and push delivery, database backup and point-in-time restore, physical iOS and Android acceptance, representative load, independent security clearance and written leadership approval. The [M4 owner checklist](tekron-m4.md#external-gate-owners) supplies the acceptance procedures. Keep production disabled until those owners record evidence. No automatic promotion follows from the local results.
