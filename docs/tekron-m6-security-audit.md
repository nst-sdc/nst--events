# Tekron M6.7 — historical club sessions and migration 204 rollout

21 December 2026 · `tekron` · Disposable PostgreSQL 16 and PgBouncer transaction pooling

**Rollout decision.** Drain legacy club writers before migration 204. Keep them drained until migration 205 commits and the guarded API is ready. The old writer and the database trigger both increment the version. The database cannot cancel a legacy callback that runs after commit. Applying these migrations does not make every combination of old clients and new schemas interchangeable.

## What changed

[Migration 205](../packages/database/prisma/migrations/20261224003800_tekron_m67_club_rollout/migration.sql) addresses the two rollout limitations recorded in M6.6. [Migration 204](../packages/database/prisma/migrations/20261224003700_tekron_m66_club_sessions/migration.sql) remains unchanged.

- The [API startup check](../services/backend/cmd/api/main.go#L110) uses a [system transaction](../services/backend/internal/database/rls.go#L129). The [club handlers](../services/backend/internal/modules/clubs/clubs.go) also call the [sqlc check](../services/backend/db/queries/phase_e_clubs.sql#L93) before creating the club or modifying membership, at lines 387, 609, 674 and 729. Failure aborts the transaction. Missing migration 205 prevents startup even when 204 is present.
- The invoker function `public.require_club_session_guard()` becomes visible on repair commit. Only `nst_app` among the runtime roles can execute it. It takes the membership writer lock through transaction end to exclude conflicting trigger DDL. It checks replication mode, trigger enablement, events, columns, target function, definer privileges and refresh lookup grants. This check assumes trusted migration owners and intact function bodies. It does not authenticate a caller-supplied identity or verify all database DDL.
- For each retained member, the repair takes the latest membership creation, join, update, soft removal or matching INSERT/UPDATE audit timestamp. Audit rows must match membership, user and club IDs. This covers role changes that left `updated_at` untouched. A family qualifies when its earliest retained token predates or equals that cutoff and it has a live, unexpired token. A revoked or expired ancestor can identify a newer rotated descendant.
- Under READ COMMITTED with full visibility, the repair locks candidate users in ID order, rechecks live families, increments each affected user's security version once and revokes all remaining unrevoked tokens in the selected families. A later independent login keeps its refresh token. All older access JWTs for an affected user fail the version check, including JWTs for those later logins. An incomplete update aborts the transaction. Output contains aggregate counts only. No new worker role, client-controlled exemption or change to logout and reuse detection was introduced.

## Version compatibility

A temporary Go harness exercised the HTTP routes with synthetic authenticated actors. It used the club handler and generated membership queries from `c6f81ef`, the pre-guard M6.6 path, and the current implementation with the same local backend dependencies. The harness advanced a disposable database from 203 to 204 to 205. Each cell was exercised directly and through PgBouncer in `exec` and `simple_protocol` modes, for 27 combinations. These were handler-level tests, without archived production binaries.

| Handler | Schema 203 | Schema 204 | Schema 205 |
|---|---|---|---|
| Legacy | One version increment, callback succeeded in the fixture | Two increments, revoked | Two increments, revoked |
| M6.6 | Unsafe. Zero increments, live tokens and no role notification | One increment, revoked | One increment, revoked |
| M6.7 | Startup check refused. Direct create attempt returned 500 and wrote no club | Same refusal pending repair | One increment, revoked |

For accepted combinations the harness checked create, add, change and remove. A role change with the trigger produced one notification even with the legacy notification code. In a separate overlap test, a legacy and a current process changed two different clubs for the same user on schema 205. Both waited behind one user lock. On all three connection paths both returned 200, two role changes and two notifications committed, no live token remained and version 1 became 4. This extra increment is why the rollout excludes legacy writers. Their late callback could also revoke a fresh login. The test did not attempt to prove every login interleaving safe.

## Rollout and recovery

1. Identify every writer, including old replicas. Pause the four club mutation routes and drain in-flight transactions, post-commit callbacks and pre-204 refresh requests. Quiesce new login and refresh issuance during the cutover. If already on 204, keep its trigger enabled and start with the repair. Do not run M6.6 against 203.
2. Confirm the migration account has full visibility and the trigger owner can bypass forced RLS. Apply outstanding migrations in order with the normal migration runner. Bound DDL waits for 204 at the runner. Allow for the audit and token scans in 205, which sets a 5-second lock timeout and a 90-second statement timeout. Record the aggregate repair notice. Production volume and lock duration were not measured.
3. If 205 fails, leave the routes paused. Verify which transaction committed and reconcile the migration runner's failed entry before retrying the uncommitted migration. Preserve 204. A failed repair leaves no new readiness function on a first installation. The fixture replay tested SQL idempotence on unchanged data. Do not routinely rerun an applied migration.
4. Check `SELECT public.require_club_session_guard()` as the API role, start the guarded API, confirm readiness and resume traffic with no legacy writers. If an application rollback is necessary after 205, the tested M6.6 handler works with that schema while the trigger remains intact. Keep writes paused if the guard fails. Do not disable the trigger or roll back the schema to accommodate a binary.

## Regression evidence

| Check | Result |
|---|---|
| [Historical rehearsal](../scripts/tekron-m67-rollout.sh) | Isolated tmpfs installation through 204. A deliberately skipped revocation rolled back the version, tokens and readiness function. Retry updated 2 users and revoked 3 tokens. Replay updated 0 and revoked 0. Controls included later login, expired and revoked families, unrelated user, soft removal and audit-only change. |
| [Concurrent refresh](../services/backend/tests/integration/tekron_m67_test.go) | Observed the PostgreSQL blocker chain before releasing each pair. Membership first yielded 401 and no replacement. Rotation first left both tokens revoked and the returned JWT and refresh token rejected with 401. Two rotations produced one success, one 401 and one live replacement with a valid JWT. |
| Additional temporary repair test | Queued the actual 205 repair behind rotation of a historical family. The replacement and its JWT were rejected after repair in 9 runs, three per connection path. |
| Fresh direct race run | `scripts/tekron-qa.sh --isolated --full` applied 205 migrations. 157 top-level tests passed in 40 packages. |
| PgBouncer transaction pooling | 39 integration tests passed in each mode, including M6.6 and M6.7. |
| [pgTAP guard checks](../packages/database/tests/pgtap/tekron_m67.sql) | 13 scripts, 197 passing assertions. App access, PUBLIC and worker exclusions, disabled and replica-only triggers checked. |
| Go and generated files | gofmt, default and tagged integration vet, standalone race run with 40 packages OK. Regenerated the normalized schema and sqlc output. No Prisma model change. |
| BenchmarkClubSessionLookup | 482,862 ns/op, 904 B/op and 20 allocations/op for repeated local lookups in one transaction. |

Selected isolated race output follows.

```text
ok github.com/nst-sdc/nst--events/services/backend/internal/modules/clubs 1.695s
PASS: TestTekronM66ClubRevocation (0.58s)
PASS: TestTekronM67ConcurrentRefresh (0.71s)
ok github.com/nst-sdc/nst--events/services/backend/tests/integration 13.879s
```

This historical M6.7 assessment covered the first 205 migration files; the first 204 matched the prior digest. Its historical 205-file fingerprint was `ac4eb27acd83a3267b34cc69251afab6fe260afb76b37107a9e66e6579df586a`. The current [migration manifest](../scripts/tekron-migrations.sha256) tracks the later 206-migration release and is not the fingerprint for this historical audit.

## Limits of historical evidence

This is a targeted repair. Hard-deleted memberships, missing audit events, purged ancestors and transaction timestamps that differ from commit order can obscure older sessions. Membership metadata or maintenance updates can conservatively prompt reauthentication. Users without qualifying live refresh families receive no historical version bump. The repair cannot reconstruct missed notifications or cancel already authorized requests. No actual participant records were examined. There is no estimate of real affected users.

Transaction-local identities still depend on trusted application code. Worker processes still share credentials. The deployment must preserve the migration owner, RLS policies and authenticated actor boundary. These local tests provide no independent security certification.

---

# Tekron M6.6 — club membership and session revocation

21 December 2026 · `tekron` · Disposable PostgreSQL 16 and PgBouncer

The four post-commit revocation callbacks described in M6.5 have been removed. The [club handlers](../services/backend/internal/modules/clubs/clubs.go) keep the authenticated actor throughout the operation. [Migration 204](../packages/database/prisma/migrations/20261224003700_tekron_m66_club_sessions/migration.sql) makes a successful membership write, security-version increment and refresh-token revocation one transaction. There is no retry queue. A database error aborts the change and reaches the HTTP error handler. The original membership and sessions remain valid after a confirmed rollback. A caller can retry the full request after the cause is corrected.

## Authorization and ordering

| Handler and source lines | Authority checked before the write | Transaction result |
|---|---|---|
| `create` 351–413 | Route requires PLATFORM_ADMIN. Club and initial administrator inserts pass RLS. | Initial administrator invalidated. A failure rolls back club creation too. |
| `addMember` 571–626 | Member-management guard, requested-role eligibility, duplicate check and INSERT policy | Only the newly added member's sessions are invalidated. |
| `updateMemberRole` 628–690 | Member-management guard, existing and requested role checks, UPDATE policy | Target sessions invalidated. One idempotent role notification and its preference-gated push are part of the transaction. |
| `removeMember` 692–735 | Member-management guard, existing role checks and UPDATE policy | Soft removal invalidates the removed member. A zero-row write cannot report success. |

The [membership queries](../services/backend/db/queries/phase_e_clubs.sql) condition updates on the membership ID, club, user, previously authorized role and active state. Conflicting edits return HTTP 409. The obsolete direct refresh-token update was removed from sqlc. Logout and reuse detection still use the existing security-version helper.

The AFTER trigger receives its target from the affected row. It checks for caller identity and full visibility of refresh tokens, increments the user's version and then revokes every unrevoked token across families. A missing version update or any remaining active token raises an error. The role notification reads the recipient preference without switching `app.user_id`. Both privileged routines use qualified relations and a fixed `pg_catalog, pg_temp` search path. The catalog showed no direct EXECUTE grant on the trigger function for PUBLIC, app or worker. Refresh lookup remains app-only among those roles.

Refresh rotation now locks the user before re-reading and locking the token. This matches the membership transaction's lock order. Under the default READ COMMITTED isolation, a rotation that commits first leaves its replacement visible to revocation. A rotation that waits for revocation sees the revoked token. [Authentication](../services/backend/internal/auth/service.go) checks the live security version on access and rejects revoked refresh tokens. The existing reuse and logout rules remain in force.

## Tests and evidence

- [Go integration regression](../services/backend/tests/integration/tekron_m66_test.go) exercised each HTTP route through authentication, authorization and the app pool. For each route an unauthorized actor received 403. A fixture-only database trigger forced an error on revocation. The handler returned a sanitized 500 and the test confirmed rollback of the membership, version and two refresh families. The old access token remained valid after rollback. Retrying succeeded, incremented the version once, and both old refresh tokens and the old access token returned authentication errors with status 401. A fresh JWT succeeded. The fixture also checked the actor and version at revocation time, audit attribution, notification counts, a conflicting user lock and successful rotation of an unrelated session.
- [pgTAP regression](../packages/database/tests/pgtap/tekron_m66.sql) also simulated a token update that silently skipped a row. The operation aborted. It checked successful retry, an inherited app role, caller preservation, push opt-out and grants. The initial scratch run had a fixture cleanup error encoding a UUID array. Cleanup now uses a typed query. Fresh isolated reruns are recorded below.
- The prior 203-file fingerprint was verified. The 204-file digest is `ea85feacf186f83655eda14878369790cb1487b184b67372d86a10c3241c6d2e`. The normalized schema was regenerated. A second sqlc generation matched the working tree. Prisma models were unchanged.

| Final check | Result |
|---|---|
| Fresh installation and isolated direct race suite | 204 migrations applied, 156 top-level tests passed in 40 packages |
| PgBouncer transaction pooling | 38 passed in exec and 38 in simple_protocol, including all four route cases in both modes |
| pgTAP | 12 scripts, 192 assertions passed, including 18 M6.6 checks |
| Go verification | gofmt, default and tagged integration vet, standalone race run with 40 packages OK |
| BenchmarkClubSessionLookup | 480,920 ns/op, 904 B/op, 20 allocations/op on a local connection repeatedly looking up the same synthetic token within one transaction |

Selected output from the final isolated race run follows.

```text
ok github.com/nst-sdc/nst--events/services/backend/internal/modules/clubs 1.710s
PASS: TestTekronM66ClubRevocation (0.59s)
ok github.com/nst-sdc/nst--events/services/backend/tests/integration 13.240s
```

## Residual trust and rollout

- The API must authenticate the actor before setting transaction-local `app.user_id`. PostgreSQL does not authenticate custom settings. Repository searches of TypeScript and JavaScript found the [generic helper](../packages/database/src/context.ts) and its [barrel export](../packages/database/src/index.ts). The dashboard proxy mentions it in a comment. No executable application call or direct context-module import was found. External consumers and dynamically constructed calls cannot be excluded by a source search.
- The trigger covers membership inserts and writes to role or deletion state by `nst_app` and transactions with a caller identity. Actorless privileged maintenance and hard deletes are outside these four routes. The trusted migration owner must have the access required by the definer functions. No app or worker privileges were broadened. Workers still share one database credential. Lease tokens prove possession, and worker processes remain trusted.
- Apply migration 204 before starting the matching API and coordinate the cutover. The old binary also increments versions. Running it with the new trigger could increment twice. Running the new binary before the trigger is installed would omit invalidation. No historical sessions were examined or retroactively revoked. Already authorized in-flight requests and an ambiguous connection failure during COMMIT are outside the rollback guarantee. Check the resulting membership before retrying an ambiguous commit.
- These findings apply to local synthetic fixtures. They provide no independent security certification.

---

# Tekron M6.5 — worker ownership and identity restoration

21 December 2026 · `tekron` · Local PostgreSQL 16 and PgBouncer transaction pooling

[Migration 203](../packages/database/prisma/migrations/20261224003600_tekron_m65_lease_ownership/migration.sql) follows migration 202. Its worker changes require the matching Go binary. Drain the old workers before switching because they use direct queue updates and cannot bind the new leases. Existing running jobs without tokens must expire before recovery. No deployment was performed. This is engineering evidence for the tested configuration, with no independent security certification.

## What changed

**Notification identity.** [Go enqueue](../services/backend/internal/modules/notifications/enqueue.go) checks the original identity read before switching, sets a savepoint, applies the recipient locally and restores the caller before releasing the savepoint. An insert, preference, push, restore or release failure rolls back to the savepoint. Cleanup uses a separate bounded context even on cancellation. An unsuccessful rollback discards the connection. Cleanup errors are joined with the original error. [Prisma enqueue](../packages/shared/src/notifications.ts) also uses a savepoint, rolls back failed writes before restoring identity, and reports restoration or cleanup failures.

[Database wrappers](../services/backend/internal/database/rls.go) explicitly clear identity in system transactions. App and worker wrappers propagate rollback failures. The optional identity setters in `events.go` and `eventresults.go` now return errors before querying. [Regression tests](../services/backend/tests/integration/tekron_m65_test.go) check authenticated and empty caller contexts, duplicate enqueue, foreign-key failure, an injected restore failure after insert, subsequent identity and row counts, and outer rollback. An actual network failure during savepoint cleanup was not simulated.

**Worker ownership.** The [worker](../services/backend/internal/worker/tekron_jobs.go) calls a bounded SKIP LOCKED claim function. Claiming or reclaiming assigns a new random UUID per job. The claim result is the only runtime path that returns this token. Neither login can SELECT, INSERT or UPDATE the token column. Prisma ignores it and sqlc omits it from JSON. The worker binds with protocol parameters even in a simple-protocol pool. Tokens must stay out of logs and job payloads.

Binding locks the row for the transaction and checks job, attempt, token, RUNNING state and the five-minute deadline. Provider requests remain outside transactions. Every later transaction binds again. The policy helper checks the same scope at statement start. Completion rechecks ownership, clears the token and prevents a second completion. Direct worker UPDATE is revoked. Worker queue reads are limited to pending promotion deduplication for the selected event. Follow-up email and promotion inserts must match the relevant work. The event counter also checks the current promotion target.

Catalog checks found worker-only runtime EXECUTE on `claim_tekron_jobs`, `bind_tekron_job`, `worker_target`, `finish_tekron_job` and `tekron_increment_event_registration_count`. PUBLIC and app execution were false on all five. The first four use a fixed catalog and temporary-schema path. The counter retains its existing fixed path and qualified references.

**Remaining trust.** The token proves possession. PostgreSQL does not verify the identity of the operating-system process. A copied live token with its job and attempt remains usable until expiry or completion. Locking serializes transactions but cannot guarantee exactly-once provider delivery. Expiry prevents new operations and does not cancel a statement already executing. Clients with the worker login can still claim due batches. Expiry, released-form work and push processing remain shared responsibilities. Refunds still rely on the existing dispatch marker and provider reconciliation.

The same process currently claims mixed payment, mail and promotion batches and performs cleanup. Separate credentials in that process would still be available to it. No login or membership was added. A stronger process boundary would require separately deployed consumers, queue routing and separate credentials. Cleanup remains a global sweep of eligible rows.

## Identity provenance

The audit distinguished trusted code that sets context from the identity it selects. **The value is not always the authenticated caller.** Custom PostgreSQL settings are writable by a connected client and are not authentication credentials.

- No runtime use of `app.worker_job_id` was found. The selectors are `app.worker_claim` and `app.worker_token`. Migration 203 lines 37–63 bind and validate them. The expiry marker comes from the worker sweep. [Form release](../services/backend/internal/worker/sweeps.go) uses a claimed form's event ID. Neither marker grants a queued lease.
- Of 164 production Go calls to user-context wrappers, 158 use request, middleware, authorizer or SSE identity. Two use verified claims or the OAuth upsert result in `internal/auth/service.go`. Four use a target selected during club administration. The refresh flow at `auth/service.go:352` uses the stored user after token lookup. The transaction wrapper rejects a nil UUID.
- [Club management](../services/backend/internal/modules/clubs/clubs.go) lines 411, 629, 713 and 760 use the initial admin or membership target after a successful mutation, only for that user's refresh-token revocation. The target may originate in a request. Authorization of the preceding mutation and its security-version update remain essential. These separate revocation callbacks currently discard their returned error. This review did not change club revocation semantics.
- Notification recipients originate in registrations, attendance, teams, clubs or the form sweep. A recipient is temporarily selected for preferences and notification writes. The generic TypeScript `packages/database/src/context.ts:11` accepts an ID from its caller and does not authenticate it. No live TypeScript application call site for that helper was found. The shared TypeScript enqueue helper reads, sets and restores identity at lines 193, 204 and 336.
- The generated foundation query reads the setting. The normalized SQL contains direct identity references in 20 functions and 31 policies, including authentication helpers, staff, registration, payments and results. These consume context. No installed function was found setting `app.user_id`. Historical migrations and test fixture setters are distinct from the installed runtime.

Direct handler setters in `services/backend/internal/modules` use the required or optional middleware identity. The optional paths use the empty system context when no authenticated user exists.

| Source | Identity-setting lines |
|---|---|
| admin/analytics.go | 66, 97, 183 |
| admin/ops.go | 29, 110, 153, 196, 238, 267, 316, 344, 370, 445, 478, 508, 555, 589, 631, 685, 736 |
| admin/users.go | 32, 93, 143, 192, 222, 270, 311, 339, 394, 473, 509 |
| clubs/clubs.go | 110 |
| eventforms/eventforms.go | 62, 121, 176, 218, 259, 304, 347, 404, 457 |
| eventresults/eventresults.go | 60, 163, 219, 256, 302, 367 |
| events/events.go | 119, 162, 201, 265, 384, 491, 587, 616, 685, 729, 769, 799, 837, 867, 894, 1001, 1073 |
| projects/projects.go | 134, 170, 247, 285, 328, 360, 404, 436, 462, 501, 534, 589, 639, 729, 799, 833, 884 |

## Reference data

The installed ACLs and restricted-role tests support retaining grants for all three shared reference tables. No worker or PUBLIC grants were observed. These grants separate database roles but do not distinguish app users.

| Table | Application scope | Reason |
|---|---|---|
| academic_programs | SELECT, INSERT, UPDATE | Auth and profile lookups plus admin maintenance at `admin/ops.go:116,158` |
| academic_batches | SELECT, INSERT, UPDATE | Auth and profile lookups plus admin maintenance at `admin/ops.go:201,243` |
| event_audience_batches | SELECT | Eligibility at `teams/teams.go:1144` |

Auth and phase E sqlc reads include shared lookups. Administrative transactions set a user locally after entering the system wrapper. An actor-only read policy would exclude pre-authentication lookups. No segment-specific visibility rule was established. Admin write authorization remains in the application. The grant tests cover app reads, program and batch inserts and update permissions, denied deletes and audience writes, and denied worker reads and updates.

## Verification

- The prior 202-file manifest matched before extension. Fresh ordered installation passed for 203 SQL files. The new manifest digest is `43a738007349212dc4b5f2a8c29c6d9abd1939f7388100d85acb2da3079c6f34`.
- `scripts/tekron-qa.sh --isolated --full` passed 155 top-level tests. Both PgBouncer modes passed 37 each. The ownership test used two separate worker connections via `TEKRON_TEST_POOLED_WORKER_URL` in each pooled run. Other worker paths retain the CI direct connection. The new tests cover rollback, wrong token, expired lease, replacement, replay and transaction reuse.
- All 11 pgTAP scripts passed 174 assertions with matching plans. [M6.4 fixtures](../packages/database/tests/pgtap/tekron_m64.sql) now require bound leases and test cross-event writes, counters and follow-ups. [M6.5 tests](../packages/database/tests/pgtap/tekron_m65.sql) exercise the actual reclaim function, token rotation, duplicate claims, app denial and reference grants.
- Go formatting, default and tagged vet, and standalone race tests passed with 40 packages OK. The local worker claim benchmark measured 1.77 ms per transaction, 2,059 B and 42 allocations per operation including database round trips. No production performance inference is intended.
- Prisma validation and generation, normalized schema regeneration, sqlc generation and shared TypeScript type checking succeeded. All 15 shared notification tests passed against the disposable instance. The first TypeScript run used the suite's existing local `nst_events_clean_test` fallback before disposal was verified. Its synthetic writes rolled back. That run expected an aborted transaction after a failed enqueue. The test now checks recovery inside the same transaction and requires an explicit `TEST_DATABASE_URL` for live cases.

Selected direct race output follows.

```text
ok github.com/nst-sdc/nst--events/services/backend/internal/worker 3.194s
ok github.com/nst-sdc/nst--events/services/backend/tests/integration 12.989s
```

---

# Tekron M6.4 — worker scope and database identity

21 December 2026 · Local disposable PostgreSQL 16 · Branch `tekron`

[Migration 202](../packages/database/prisma/migrations/20261224003500_tekron_m64_job_scope/migration.sql) adds restrictive policies on top of migration 201's column grants. The original 201-file fingerprint was checked before extending the manifest. The changes require a coordinated worker rollout. A worker without claim context will see no scoped rows. Drain old workers before applying the migration and starting the matching build. No deployment was performed.

## Worker records

- [Tekron worker](../services/backend/internal/worker/tekron_jobs.go) passes the claimed job ID and attempt into each transaction, including the second transaction after the refund provider call. The database checks RUNNING status and attempt, then reads targets from the stored payload. A stale attempt is hidden after reclaim. The worker can update scheduling and lease fields but cannot rewrite payloads or enqueue refunds.
- Refunds can read and lock the named payment. Writes must leave it REFUND_PENDING or REFUNDED. The existing Go checks still determine whether to submit a refund. Email reads the named registration, its recipient, explicitly addressed staff or incident recipients, and the payment matching both IDs. The fixed-path worker-only function `worker_email_recipient()` resolves one recipient without recursively entering the users policy.
- Waitlist promotion sees active, pending and waitlisted registrations for its event. Only waitlisted rows can move to registered or pending payment. Expiry can change overdue pending holds to expired. Expired rows with overdue holds remain readable in the expiry scope for UPDATE RETURNING. [Form release](../services/backend/internal/worker/sweeps.go) selects registered participants of the released event. Push lookup permits users named in processing notifications.
- **Residual trust.** The worker shares a database identity across processes. Claim settings select work and do not authenticate the process. Workers can see queue records, manage leases and enqueue email and waitlist work. Running claims remain valid until status or attempt changes. Expiry is a global sweep and processing push recipients are shared. These policies constrain individual statements but cannot establish exclusive job ownership or validate provider results.

## Four tables reviewed

| Table | Effective boundary and evidence |
|---|---|
| academic_programs | Shared app SELECT, INSERT and UPDATE. Worker reads and app deletes denied. Synthetic program creation passed. |
| academic_batches | Same privileges. Synthetic batch creation referencing the program passed. |
| event_audience_batches | App lookup only for team eligibility. App writes and worker reads denied. |
| consumed_sse_tickets | RLS enabled. App inserts and reads only the JTI conflict key. Worker sees expiry only for expired rows and can delete only those rows. A two-ticket test confirmed the live ticket survived cleanup. |

The first three retain role grants without RLS. Admin maintenance uses system transactions in `internal/modules/admin/ops.go`. Authorization between app users remains in Go. The SSE consumer in `internal/modules/sse/ticket.go` also uses a system transaction. Its conflict check needs a SELECT policy on the JTI key. The database does not authenticate the ticket holder.

## Fourteen policy helpers

All fourteen lost PUBLIC EXECUTE and retained app execution. The migration checks direct policy dependencies and worker table privileges. The installed catalog and role tests gave these groups.

| Worker execution | Helpers |
|---|---|
| Retained for policy evaluation | current_user_global_role, can_see_user_as_organizer, is_published_project_participant, is_published_result_winner, is_fest_staff_global_reader, has_club_role, is_active_club_member |
| Denied | can_checkin, is_cms_manager, is_dept_staff, is_event_results_manager, is_event_results_publicly_visible, is_fest_member, is_src |

This compatibility check covers the installed policy graph. Recheck it when changing roles, policies or nested function calls. External roles were not tested.

## Identity and verification

[Database transaction wrappers](../services/backend/internal/database/rls.go) reject nil user IDs, set identity locally with a parameter and roll back on early exit. System transactions omit identity. Notification enqueue temporarily selects the recipient and restores the previous setting. Its existing capture and restore calls ignore errors, so error-path restoration remains unverified. A SQL client can set custom settings. The API must derive identity from authenticated requests and must not expose arbitrary SQL.

[Transaction tests](../services/backend/tests/integration/tekron_m64_test.go) cover identity visibility, commit, rollback, app helper execution and unclaimed worker denial. The CI topology pools the app and connects the worker directly. Both transaction pool modes passed 35 tests each. [M6.4 pgTAP](../packages/database/tests/pgtap/tekron_m64.sql) added 20 assertions including two events, two payments, stale claims and a worker with app identity settings. Ten scripts passed 150 assertions. The earlier M6.3 suite also verifies denied column and table access.

All 202 migrations applied to a fresh disposable instance. The full isolated race run passed 153 top-level tests. Backend formatting, ordinary and tagged vet, and the separate race run (40 packages OK) passed. Selected isolated output follows.

```text
ok github.com/nst-sdc/nst--events/services/backend/internal/worker 3.119s
ok github.com/nst-sdc/nst--events/services/backend/tests/integration 11.268s
```

These results apply to the synthetic fixtures and disposable roles only. No independent security certification is claimed.

---

# Tekron M6.3 — database permission changes

20 December 2026 · Branch `tekron` · Disposable PostgreSQL 16 only

This section supersedes the M6.1 status for the seven findings in the supplied assessment. The original M6.1 record follows unchanged. These results cover the tested application roles and synthetic fixtures. They do not certify production, other migration owners, external clients or all RLS policies.

[Migration 201](../packages/database/prisma/migrations/20261224003400_tekron_m63_role_boundaries/migration.sql) follows `20261224003300_tekron_profile_organisation`. The previous 200 files matched the existing fingerprint before the manifest was extended. [Restricted-role regression tests](../packages/database/tests/pgtap/tekron_m63.sql) run inside a transaction and roll back. The assessment classified F-01 through F-04 as P1, F-05 and F-06 as P2, and F-07 as a P1 verification gate.

## Findings and evidence

**F-01 · Column access verified.** The baseline install gave the worker table-wide SELECT on all three tables. Migration lines 3–12 replace it with four user columns, ten registration columns and eleven payment columns. The lists cover recipient and ticket email, refund reconciliation, expiry and waitlist processing in `services/backend/internal/worker/tekron_jobs.go` lines 96–103, 267–334, 392–485 and 580–694. Also checked `db/queries/phase_g_worker.sql` lines 29 and 134 and generated `internal/database/sqlc/phase_g_worker.sql.go` for user existence and registered recipients. The worker can still read email, names and ticket codes for delivery. pgTAP allows those projections and rejects each of `ticket_secret`, `google_sub`, `global_role` and `security_version` with SQLSTATE 42501.

**F-02 · Column restrictions verified. Row scope remains open.** Lines 3–12 remove table UPDATE. Registration writes are limited to `registration_status`, `hold_expires_at` and `waitlist_position`. Payment writes are limited to `status`, `gateway_refund_id`, `refund_error` and `updated_at`. pgTAP permits both projections and rejects ownership and amount changes. Existing worker tests exercise real writes with fake providers. Cross-event expiry and refund jobs still use the existing row policies. These grants cannot enforce a particular job claim or a complete state transition sequence. No new eligibility or refund business rule was introduced.

**F-03 · Verified.** The ACL block at line 80 removes PUBLIC and worker execution of `mark_attendance`, `mark_attendance_v5` and `review_flagged_attendance`. pgTAP calls each as the worker and checks application execution privileges. Both pooler modes exercise `TestPhaseFAttendanceQRMarkingGeofenceCollisionAndDisputes`. Authenticated identity still comes from trusted application transaction context.

**F-04 · Verified for application context.** Lines 23–49 and the ACL block protect both entry points. The Go handler in `internal/modules/projects/projects.go` around line 707 uses a direct INSERT in a user transaction. The policy now requires the current reporter and a published, nondeleted project. The function introduced in `20261015210000_harden_projects_security_definer_and_rls` checks the same conditions using qualified tables and a fixed path. PUBLIC and worker execution were revoked. pgTAP covers both successful paths, mismatched identities, missing identity and worker denial. A database client trusted to set `app.user_id` remains responsible for authenticating that value.

**F-05 · Verified.** Lines 51–77 replace the body from `20261016000000_allow_result_winner_user_select` without changing its signature or ACL. The helper uses `pg_catalog, pg_temp` and explicitly names each public relation. pgTAP checks the installed setting and calls the helper as the app. The users SELECT policy retains the helper.

**F-06 · Privilege restrictions verified. Four no-RLS exceptions remain.** Lines 14–21 preserve shared academic lookups and application insert/update for the admin operations in `internal/modules/admin/ops.go`. Academic deletes are denied. Audience mappings are read-only for the team eligibility query in `internal/modules/teams/teams.go:1144`. The replay ledger supports the conflict-safe insert in `internal/modules/sse/ticket.go:47`. The app can read only the conflict key and cannot reset rows. The worker retains DELETE and expiry-column SELECT for cleanup. pgTAP checks these operations. Administrative authorization still depends on Go. The ledger does not enforce an expiry predicate on DELETE. External maintenance clients were not tested.

**F-07 · Targeted revocations verified.** The final block names the affected legacy functions, retaining existing app execution before revoking PUBLIC and worker access. It covers attendance, reports, authentication, team and event operations, counters and trigger routines. It does not rely on default privileges. On the disposable install, 127 non-extension public-schema routines were counted before pgTAP setup using `pg_proc`, expanded ACLs including defaults and effective worker privileges. Of 121 definers, 103 were unavailable to the worker, 14 were PUBLIC policy dependencies and four had worker access without PUBLIC. Those four were `event_has_released_form`, `tekron_increment_event_registration_count`, `tekron_queue_clock_notices` and `tekron_notice_current`. Of six invoker routines, four had PUBLIC execution and one additional routine was worker-callable. The pgTAP dependency check rejects any worker-callable definer outside policy dependencies and three named jobs. A policy dependency alone does not establish that every caller needs direct execution. The 14 shared helpers remain a review item for any future role split.

## Validation

- Fresh installation of all 201 ordered SQL files passed on disposable PostgreSQL. The manifest is `201 73614255e996ab70c9bcdf20346155113d93e88b56fae23dc97e24899b2b955b`. Prisma model definitions did not change. The normalized schema was regenerated and sqlc v1.31.1 output compared identical in a temporary copy.
- `scripts/tekron-qa.sh --isolated --full` passed with race detection. Coverage included `TestWorkerJSONBEnqueueStaleLeaseAndIdempotentHandlers` for fake mail, refund and waitlist jobs, `TestTekronM2RegistrationTeamWaitlistAndWorkerReliability`, staff attendance and `TestResultsCertificatesPointsHandoverAndFeedbackE2E`.
- A private Compose project used loopback ports, the CI PostgreSQL and PgBouncer images, and direct worker connections. Transaction pooling passed 34 top-level tests each for `exec` and `simple_protocol`. The nine pgTAP scripts passed all 130 assertions including 36 in the new file.
- Backend `go vet ./...`, tagged integration vet and `go test -race -count=1 ./...` passed. The last command reported 40 packages OK. Dashboard and mobile tests were not run because no client or API contract changed. No provider calls or institutional database checks were performed.

Selected race output from the isolated run follows.

```text
ok github.com/nst-sdc/nst--events/services/backend/internal/worker 3.244s
ok github.com/nst-sdc/nst--events/services/backend/tests/integration 11.145s
```

---

# Tekron M6.1 — database security audit status

**NOT TESTED · Production remains NOT READY · Independent certification BLOCKED**

M6.1 reviewed **0 of the 200 migrations** recorded in M6 for security. No object inventory was collected. The zeros below count objects reviewed. The number of objects present is unknown.

| Scope | Reviewed | Status |
|---|---:|---|
| Database roles and grants | 0 | NOT TESTED |
| RLS-enabled tables | 0 | NOT TESTED |
| RLS policies, applicable roles, `USING`, `WITH CHECK` and user or event isolation | 0 | NOT TESTED |
| `SECURITY DEFINER` functions, owners, `search_path`, `EXECUTE` grants, dependencies and authorization | 0 | NOT TESTED |

Restricted-role permission checks in disposable PostgreSQL databases were **NOT TESTED**. No evidence was collected linking findings to migrations, SQL objects or application code paths. Severity remains unassessed across all categories. No conclusion about the presence or absence of critical vulnerabilities can be drawn.

No fixes were applied and no regression tests were added or run for M6.1. The earlier migration and test results below contribute no security review coverage. This report provides no independent certification.

## M6 historical regression evidence

**20 December 2026 · Security audit incomplete · Independent certification BLOCKED**

Tested the existing working tree on `tekron`, tracking `origin/main` at `c6f81ef0be7629c9084406f6eecce0bacbc910e5`. The working tree included 269 previously changed or untracked files. The commit alone does not reproduce this run. See the [M5 release record](tekron-m5.md) for the baseline.

### Scope and findings

This record covers migration integrity, clean database installation and the existing regression suites. It provides no institutional security certification. The targeted vulnerability-discovery review and per-object PostgreSQL catalog assessment were not performed.

| Requested evidence | Status |
|---|---|
| Migration integrity and application | PASS for all 200 files. The fingerprint below covers the ordered names and content. |
| Individual migration security review | NOT TESTED. Applying SQL and checking its fingerprint does not establish that its authorization behavior is correct. |
| Individually reviewed functions | None. No per-function assessment of privileged execution, ownership, search path or grants. |
| Individually reviewed policies | None. No policy-by-policy assessment of cross-user or cross-event access. |
| Role and transaction behavior | Existing functional regressions only. Their results apply to the tested identities, scenarios and disposable environment. |
| Critical, high, medium and low findings | Unassessed at every severity. There is no basis for assigning counts, a clean audit opinion or a vulnerability-to-migration attribution. |
| Fixes and new regression cases | None. No confirmed defect arose from the recorded runs. No SQL, authorization, test code or applied migration changed. |

### Reproduction and evidence

At the time of this historical M6 assessment, the checked-in 200-migration fingerprint matched `scripts/tekron-migrations.sha256` exactly.

```text
200 8d96dc3fb1d1d49cd21be0ba21179d9e5409c0b123dced82c3059c1954489e19
```

A fresh disposable PostgreSQL instance received the ordered SQL through the local QA runner. A separate private Compose project used unique container names and ephemeral loopback ports for PostgreSQL and PgBouncer. The standard CI preparation step validated Prisma, generated the client and applied migrations in the disposable project. Fixture administration, pooled app access and direct worker access used separate settings. No live infrastructure or real payment or email provider was used.

| Existing check | M6 result |
|---|---|
| Go vet, default and tagged integration | PASS, both commands exited 0. |
| Go race, no database settings | PASS, 40 packages reported ok. DB-dependent coverage is counted separately. |
| Direct PostgreSQL, serialized race run | PASS, 152 top-level tests in 40 packages, zero top-level failures or skips. |
| PgBouncer transaction pooling, exec | PASS, 34 top-level tests, zero failures or skips. |
| PgBouncer transaction pooling, simple_protocol | PASS, 34 top-level tests, zero failures or skips. |
| pgTAP | PASS, eight scripts, 94 successful assertions, no failed assertions. |

Counts overlap between runs. The two PgBouncer runs each passed the existing authorization matrix, business-domain RLS, team registration and capacity, and pool-reuse regressions. The payment integration case exercises the existing signed webhook commit and rollback assertions with a subsequent participant transaction and a separate worker identity. These observations do not establish coverage of all authorization paths or the permissions of an institutional deployment.

Commands from the repository root and the underlying CI integration command follow. The CI service steps ran in a temporary copy with the isolated Compose names and ports. The preparation step recreates a test database and must stay in disposable infrastructure.

```sh
(cd services/backend && go vet ./...)
(cd services/backend && go vet -tags tekronqa,integration ./tests/integration)
(cd services/backend && go test -race -count=1 ./...)
scripts/tekron-qa.sh --isolated --full

# Within the isolated CI project only, with its service helper and environment
bash "$SERVICE_HELPER" prepare-db
bash "$SERVICE_HELPER" run-pgbouncer-test exec
bash "$SERVICE_HELPER" run-pgbouncer-test simple_protocol
PG_CONTAINER="$DISPOSABLE_POSTGRES" bash scripts/ci/pgtap.sh
```

Each pooler mode invoked `make -C services/backend test-integration`, which runs `go test -tags=integration -race -count=1 -v ./tests/integration/...`. The standard Go race output included the following lines.

```text
ok   github.com/nst-sdc/nst--events/services/backend/internal/database  1.967s
ok   github.com/nst-sdc/nst--events/services/backend/internal/worker    1.722s
ok   github.com/nst-sdc/nst--events/services/backend/tests/integration 1.579s
```

## Outstanding institutional decision

The release owner should obtain a signed, scoped assessment from the institution's authorized database and security reviewers for the actual candidate and environment. The repository identifies @nst-events-security and @nst-events-backend as relevant contacts. The required independent review, environment-specific sign-off and [M5 launch gates](tekron-m5.md#remaining-launch-gates) remain open. **Production remains NOT READY.**
