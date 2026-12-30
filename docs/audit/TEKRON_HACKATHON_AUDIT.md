# Tekron hackathon release audit

29 December 2026 · Local working tree based on `5d43c49`

## Remediation and retest

The working tree includes fixes for the audit findings below. **Keep deployment on hold pending the database and network tests.** The original findings and file locations are retained for regression testing.

| Area | Changes in the working tree |
| --- | --- |
| Registration and participant hub | Registration and cancellation maintain an edition-wide student lock. The roster includes active registrations and uses the actual check-in records. Draft and submit requests share deadline and eligibility checks. |
| Staff access | Campus access follows the event department. Event, team and edition identity are checked together. The migration scopes access to the 22 tables and separates score history. Routine exports omit join codes. |
| Judging | Both rounds support assignment. A conflict releases the seat. Rerun assignment for missing or deciding reviews. The server checks active grants, conflict clearance and the judging window. Scoring locks the rubric and submission checks the saved revision. |
| Results | Any failed eligibility check by a valid reviewer excludes that team. Incomplete reviews and unresolved score gaps block promotion. Only publication advances statuses and creates winner records. Reopened and resubmitted scores can require a fresh promotion. |
| Operations and dashboard | A late extension lasts 30 minutes for an existing draft, within a permitted phase. Round 2 requires at least one active team member checked in. Mentor claims, meal windows, appeal times, winner documents and audience-specific notices are checked. The hub refreshes live fields every 15 seconds. The score drawer isolates remarks and blocks submission during saves or while remarks remain unsaved. |

### Verification after fixes

- Go formatting and vet passed. The full race run encountered local socket binding denials in server, mailer, payment, SSE and Expo. With nine socket-dependent tests excluded, 43 packages reported OK, including two with no remaining tests. Focused race results follow.
- Dashboard typecheck, scoped ESLint and 639 tests in 97 files passed. The separate privacy-policy HTTP suite timed out starting its server. The isolated Webpack production build generated all 73 static pages using cached font assets. Google Fonts and the live sitemap API were unavailable.
- OpenAPI validation and route parity passed for the updated contract, including 49 hackathon paths and 55 operations. The generated Go and TypeScript types, embedded API specification and SQLC models are refreshed. SQLC compiled the project and a separate set of 123 inline SQL statements against the local schema snapshot.
- Prisma validation passed. The schema comparison covered 22 tables, 310 columns, 70 foreign keys and 15 explicit indexes. The SQL migration retains stricter non-null checks on six array fields. Apply the migration before deploying the backend. Prisma schema synchronization alone omits the access policies, triggers and custom checks.
- The ranking benchmark for 600 teams took 229,798 ns/op with 4 allocations. The deadline check took 10.75 ns/op with zero allocations. These timings exclude database I/O.

```text
ok   github.com/nst-sdc/nst--events/services/backend/internal/modules/hackathon     1.379s
ok   github.com/nst-sdc/nst--events/services/backend/internal/modules/judging       1.341s
ok   github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz     1.187s
ok   github.com/nst-sdc/nst--events/services/backend/internal/modules/tekronresults 1.314s
ok   github.com/nst-sdc/nst--events/services/backend/internal/modules/fest          1.305s
ok   github.com/nst-sdc/nst--events/services/backend/internal/worker                1.429s
--- PASS: TestOpenAPIRouteParity (0.39s)
```

The uncommitted migration was edited in place on the assumption that it has never been applied. If another environment recorded the original migration, preserve that version there and port the changes to a forward migration. No database was migrated during this retest. The schema snapshot was synchronized from DDL. Regenerate it from PostgreSQL after the migration test.

For a disposable migrated database, set `HACKATHON_TEST_DATABASE_URL` to a fixture connection allowed to switch to `nst_app`. From `services/backend`, run `go test -race -count=1 -v -run TestHackathonRegistrationAndReviewsDB ./internal/modules/hackathon`. It rolls back all fixture changes. It skipped locally because PostgreSQL could not start. Also complete the HTTP release retest at the end of this report, including email worker delivery to a test sink.

## Original audit before fixes

**Original deployment decision.** The participant hub, command center, judge assignment and results promotion each contain SQL that is incompatible with the checked-in schema. Two focused UI tests also reproduced scoring errors. The passing tests cover route registration and scoring helpers without exercising these workflows.

This is a review of the uncommitted hackathon and judging changes, including their dependencies on existing Tekron code. No application code, migrations or live data were changed during the audit. Line numbers refer to the reviewed working tree. Backend module paths below start at `services/backend/internal/modules/`. Dashboard page paths start at `apps/dashboard/app/(fest)/tekron/`.

## 1. Fix the database calls before testing the workflow

These findings come from comparing handler SQL with the Prisma migrations and `services/backend/db/schema.sql`. PostgreSQL could not start in the sandbox, so the predicted database failures have not been observed on a running server.

| Priority | Workflow and evidence | Effect and required correction |
| --- | --- | --- |
| Blocker | Participant hub, `hackathon/hackathon.go:447–452` | The roster orders by `er.created_at`. Registrations have `registered_at` instead (schema line 7077). Any team reaching this query gets an error. The page then suggests joining a team. Use an authorized roster read and distinguish errors from an empty roster. |
| Blocker | Staff overview and participant twist, `hackathon/ops.go:86,660` | Neither query can resolve `check_ins.undone_at` (schema lines 6871–6883). Undo deletes the scan (line 5573). Use the existing check-in model and test before release, after release, on check-in and after undo. |
| Blocker | Assign judge, `judging/judging.go:280–296` | The conflict target is `(fest_id, email)`. The unique index includes `fest_role` and `department_id` (foundation migration line 103). The ignored statement error aborts the transaction. Preserve existing roles and make repeated assignments idempotent even with a NULL department. |
| Blocker | Promote rankings, `judging/judging.go:1034–1073` | The conflict target is `(event_id, kind)`. The index also includes `version` (foundation migration line 310). Reuse the draft rules in `tekronresults/results.go:255–257`. Preserve published entries. Do not advance team status or create winner logistics until publication. Replacing a draft must leave no stale winners. |
| Blocker | Participant roster and eligibility, `hackathon/hackathon.go:447–452,846–854` | Under the normal application role, registration SELECT policy (schema line 12061) limits an ordinary student to their own row. A leader can therefore count one member for a full team. Inspect the existing authorized roster and active-member helpers (schema lines 1951, 5899, 6292). Test as a student, including cancelled and waitlisted registrations. |

The foundation migration is `packages/database/prisma/migrations/20261219000000_tekron_3_0_foundation/migration.sql`. Run the whole migration history with a disposable Postgres 16 and PostGIS database. Regenerate the schema snapshot afterward. The current snapshot does not contain the 22 new tables.

## 2. Protect scoring and results

| Priority | Evidence | Effect and required correction |
| --- | --- | --- |
| Blocker | `judging/judging.go:485–490,553–565,634–648,776–808` and `staff/judging/page.tsx:47–54,83–86` | Declaring a conflict records it but still opens the queue. Queue and field saves check team assignment without verifying an active judge role and a cleared declaration. Submit checks only evaluation ownership. Require a current role, active assignment, cleared conflict, valid round, open evaluation window and editable state on every operation. Recheck on submit, including after revocation. |
| Blocker | `judging/judging.go:305–410,883–924,1022–1027` and `judging/scoring.go:133–135,212–221` | The sole team-assignment writer hardcodes Round 1. A Round 2 campus assignment cannot populate the queue. Round 1 relaxes the campus rule on the second pick and stops if no other campus exists. A score gap above 20 only sets a flag. Finalist selection accepts a single sheet, unresolved disagreement or a failed eligibility check. Add explicit Round 2 and third-judge assignment, ensure distinct reviewers, and block promotion until all required reviews and eligibility checks are complete. |
| High | `judging/judging.go:61–86,110–138,180–204,839–858` | An authenticated rubric read can create defaults. Criteria can be replaced after scoring starts, leaving totals calculated under different weights. Reopen records a fixed prior status without validating the actual one. Restrict initialization, lock or version scored rubrics, and require a reason and a valid prior state for reopen. |
| High | `judging/judging.go:634–663,776–808,839–858` | Save locks the assignment before the evaluation. Submit and reopen acquire these resources in reverse order. Unqualified locking joins also lock campus rows. Use a consistent, narrow lock order and test concurrent saves, submit and reopen. |

### Reproduced in the actual score drawer

Two temporary Vitest and jsdom checks exercised `apps/dashboard/components/tekron/hackathon/ScoreSheetDrawer.tsx`. Both failed. The temporary tests were removed after the audit.

1. Edit Team A's remarks, blur, then rerender the same drawer with Team B and its saved remarks. The textbox still contained Team A's text. Lines 315–323 use an uncontrolled default value, and `staff/judging/page.tsx:328–344` reuses the drawer. A later blur can save the previous team's text against the new team. Key the editor by team and round, and isolate pending edits by that identity.
2. Render a complete sheet with a criterion save in progress. Submit remained enabled (lines 102 and 351). A blur-triggered comment save can race the final lock. Wait for all writes, surface failures, and require confirmation of the latest saved revision. In `staff/judging/page.tsx:108–141`, clearing a criterion also retains the old total through the null fallback. Verify the total and rank clear together.

## 3. Enforce participation rules and campus boundaries

| Priority | Evidence | Effect and required correction |
| --- | --- | --- |
| Blocker | `hackathon/hackathon.go:734–769,789–812,839–899` | Final drafts remain writable during demos, judging and completion. A draft save can overwrite a submitted row while preserving its submitted status. Round 2 does not require qualification, check-in or an unexpired timestamp. A locked submit affecting zero rows still advances the team. Apply the same eligibility and time checks to both writes, enforce valid state transitions atomically, and check affected rows. |
| Blocker | `hackathon/ops.go:516–539,853–873` | Campus setup does not verify the event belongs to the edition's fest. Direct entry checks the edition grant but never binds the supplied campus and team to it. An existing unrelated team's status can be changed. Resolve fest, edition, campus, event and team together before writing. Reject mismatches without side effects. |
| High | `festauthz/policy.go:361–385`, `hackathon/ops.go:75,965,1866–1880` | Several local roles receive fest-wide access to submissions, scores, timers, mentor actions or meal claims. The CSV includes team join codes and the preview gate uses submission access. Define explicit campus grants and test each local role against a second department. Remove join codes from routine exports. |
| High | New migration lines 83–95 and 524–525, `hackathon/hackathon.go:423–428` | Nothing populates `hackathon_participants` during registration or joining. The existing unique registration key is per event (schema line 9355). One student can have registrations in multiple campus events and the hub uses an unordered first match. Enforce the edition lock transactionally across create, join, leave and cancellation. All 22 new tables grant unrestricted row access to `nst_app`, including score history. The database provides no secondary isolation for these paths. |
| High | `hackathon/ops.go:1454–1481` and `hackathon/hackathon.go:939–950` | Any leader can create a winner record and mark documents submitted. Winner status, cutoff and lock are unchecked. Member document storage has no application workflow. Appeals ignore the configured window. Enforce published results, deadlines, lock state and actual document requirements. |
| High | `hackathon/hackathon.go:173–201,250–257,295–305` | Public discovery includes drafts and problem statements ignore edition status. Anonymous reads clear the user identity, while the teams policy requires a user (schema line 12155). Counts and published winners can be empty. Expose only approved public fields through a narrowly scoped read and test anonymously. |

## 4. Other workflow gaps

- **Role setup.** `festauthz/policy.go:393–405` omits the four new roles from appointment checks used by `fest/fest.go:699,753`. Verify assignment and removal for mentor, faculty, rep and judge accounts through supported staff flows.
- **Broadcasts and meals.** `hackathon/ops.go:1190–1216,1800–1838` reads registrations under the staff user's row permissions. Test staff with no global admin privileges. Only seven participant audiences have matching branches. Judges, mentors and local staff have none. Only in-app notifications are written despite the email channel default. Meal slots enforce uniqueness but ignore opening and closing times.
- **Mentor claims and overrides.** `hackathon/ops.go:273–293,914–925` can report success after zero rows change. A second mentor can receive a successful claim response, and resolution does not check the claimant. The late override marks the submission late while the deadline gate ignores that override.
- **Live updates.** `services/backend/internal/http/server/router.go:165` supplies a nil publisher. `hackathon/hackathon.go:957–960` then skips phase publication. The participant page loads on mount and after actions. Test a phase change while a participant leaves the page open.
- **Dashboard data.** The landing, hub and mentor pages hardcode one edition slug. The staff page picks the newest edition without a selector. The landing rubric is static. The hub omits `techStack` from Round 1 saves, which can erase existing values. Failed requests can look like an empty edition or an unregistered participant.
- **Contract and maintainability.** OpenAPI contains 48 paths and 54 operations. The mentor request at `services/backend/api/openapi/openapi.yaml:6941` advertises an optional generic body and 200. The handler requires fields and returns 201. Add typed requests, status codes and negative cases. Address ignored transaction errors, per-team database writes and the mutable phase map before scaling up.

## Verification record before fixes

| Check | Result |
| --- | --- |
| Read-only formatting check on the affected Go files, `go vet ./...`, dashboard `tsc --noEmit --incremental false` | Passed |
| Focused race run and OpenAPI parity | Passed as shown below. The server package also passed with its port-binding test excluded. |
| Full `go test -race -count=1 ./...` | Failed in server, mailer, payment, SSE and Expo tests when the sandbox denied local socket binding. |
| `go test -bench=. -benchmem ./internal/modules/judging` | 155,035 ns/op, 84,010 B/op, 4 allocations/op for the existing 600-team benchmark. This measures in-memory ranking only. |
| Dashboard Vitest | Initial run had two localStorage failures and a production HTTP suite startup failure. With Node 25's experimental Web Storage disabled and that HTTP suite excluded, 636 tests passed across 96 files. The two focused drawer checks above ran separately. |
| ESLint on changed Tekron pages and components | Seven errors from setting state in effects and one unused-variable warning. See hub line 196, staff hackathon lines 60, 107, 111, 115, judging lines 66, 70 and mentor line 47. |
| Database and end-to-end coverage | Unverified. PostgreSQL initialization was denied shared memory, Docker was unavailable and no live database was used. |

```text
ok   github.com/nst-sdc/nst--events/services/backend/internal/modules/hackathon  1.189s
ok   github.com/nst-sdc/nst--events/services/backend/internal/modules/judging    1.182s
ok   github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz  1.090s
--- PASS: TestOpenAPIRouteParity (0.19s)
PASS
ok   github.com/nst-sdc/nst--events/services/backend/internal/http/server       1.544s
```

## Release retest

Seed two festivals, two departments and at least two campus events with distinct teams. Exercise the actual HTTP handlers as ordinary users under `nst_app`. Verify registration and concurrent joins, complete team visibility, deadline boundaries, judge revocation and conflicts, the third review, draft replacement, publication and winner verification. Include an anonymous results read and cross-campus denial cases. Repeat the drawer checks with delayed responses and failed saves. Run the full race suite, dashboard suite, lint and production build in an environment that supports local servers before lifting the hold.
