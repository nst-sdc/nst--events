# NST Events · Tekron staff implementation plan

**30 December 2026 · Proposed for review · No implementation has started**

The first release fixes role changes and gate access. The next release gives staff one place to see their duties and open the right action. Subsequent releases move one workflow at a time into that workspace, keeping existing links usable throughout.

**Scope** covers every current `/tekron/staff` page, its Go and PostgreSQL dependencies, workers, shared dashboard components, and the public and participant journeys affected by staff actions. Changes to the public site are limited to those integrations. The separate student portal, native mobile app, unrelated festivals and payment provider policies stay out of scope.

[Delivery sequence](#delivery-sequence) · [Route map](#route-map) · [Access model](#access-model) · [Backend design](#backend-design) · [Implementation backlog](#implementation-backlog) · [Participant impact](#participant-impact) · [Verification](#verification) · [Rollout](#rollout)

## Delivery sequence

Each row is a reviewable milestone. Check off each backlog item only after testing the change and demonstrating it in the corresponding role. Existing work in the local tree must be reconciled before implementation.

| Phase                                             | Deliverable                         | Depends on    | What staff should be able to demonstrate                                                        |
| ------------------------------------------------- | ----------------------------------- | ------------- | ----------------------------------------------------------------------------------------------- |
| [1](#phase-1--access-and-reliability)             | Access and reliability              | Current audit | Replace a role safely, verify the remaining permissions, open only the right gate or kit action |
| [2](#phase-2--shared-workspace-and-design-system) | Shared staff workspace              | 1             | Sign in once, switch context, search and open a precise record on desktop and phone             |
| [3](#phase-3--people-and-staffing)                | People and permissions              | 1–2           | Invite a team, preview assignments and expiry, resolve conflicts, revoke access                 |
| [4](#phase-4--home-readiness-and-events)          | Home and Events                     | 2–3           | Find the next duty, identify coverage gaps, change a schedule and verify notifications          |
| [5](#phase-5--participants-gate-and-collections)  | Participants and gate               | 1–4           | Find a participant, resolve an entry issue, verify a scan and issue a kit                       |
| [6](#phase-6--work-operations-and-support)        | Work and Operations                 | 2–4           | Replace a missing volunteer, hand over a shift, escalate an incident, close a support case      |
| [7](#phase-7--hackathon-judging-and-results)      | Hackathon and results               | 1–5           | Run a campus from setup through scoring, publication, certificates and handover                 |
| [8](#phase-8--finance-administration-and-release) | Finance, administration and release | 1–7           | Reconcile reports, verify audit history and sessions, rehearse cutover and recovery             |

**Sequencing.** Complete the safety fixes first. Phase 2 introduces the shared experience behind a feature flag. Keep the old workspaces available until every task they support has a tested destination. Phase 6 can proceed independently of the gate redesign once the access and event contracts are stable. Start the hackathon contract tests early. Keep the production switch separate from development and staging.

**Planning units.** Each numbered work item below is a candidate pull request or a small series of related pull requests. Deliver the database, API, UI and tests for a single user journey together. Assign the lead for each item before starting it. Backend owns policy, transactions and workers. Dashboard owns navigation, accessibility and client state. QA owns the role matrix and rehearsals. Festival operations owns workflow acceptance. Finance owns reconciliation sign-off. These are responsibilities, not staffing assumptions or delivery dates.

### Audit baseline

The audit examined the `tekron` working tree based on `5d43c49`, including uncommitted staff and hackathon changes. Re-run the baseline on the selected implementation revision and record the diff. Preserve existing work.

| Observed                                                                                                                                                            | Implication for implementation                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 21 staff pages, four separate role dashboards, 12,833 lines across the route tree and shared staff UI folder                                                        | Migrate by workflow and retain links to unfinished areas                                            |
| 93 documented `/v1/staff` paths, 115 operations, 98 referencing generic responses                                                                                   | Give each migrated operation a concrete response schema. Include related routes outside this prefix |
| 138 direct `tekronFetch` calls in staff pages, no direct React Query usage there                                                                                    | Reuse the dashboard query provider and existing authentication wrapper                              |
| Dashboard TypeScript and Go route parity passed                                                                                                                     | Preserve both checks. Route parity alone cannot validate payloads                                   |
| 127 frontend tests passed, 19 failed, including 18 staff failures. Scoped lint found 5 errors and 9 warnings                                                        | Separate outdated fixtures from product defects. Track the participant sign-in failure separately   |
| A focused Go race run hit a local socket restriction in the Razorpay adapter test. The other payment checks passed on a filtered rerun. Database tests were skipped | A complete race run, migrated database and authenticated browser rehearsal remain outstanding       |

This baseline comes from code inspection and automated checks. It is not a production performance measurement or evidence that the database migrations have been applied.

## Route map

Keep `/tekron/staff` as the canonical entry. The ten possible navigation sections are **Home, Events, People, Work, Participants, Operations, Hackathon, Results, Finance and Administration**. The server supplies allowed actions. The client maps those actions to navigation and labels. A volunteer may see only Home, My work, Scanner and Help.

The paths below are relative to `/tekron/staff`. Existing URLs can remain canonical even when their navigation labels change. New paths are proposals. Preserve validated event, campus, round, record and filter parameters on redirects.

| Existing page | Destination and change                                                                                           | Phase |
| ------------- | ---------------------------------------------------------------------------------------------------------------- | ----- |
| `/`           | Home. Replace the long directory, assignment forms and ticket thread with a briefing, priorities and deep links  | 2, 4  |
| `/src`        | Home in festival scope. Keep senior decisions, disputes, emergency actions, live totals and department readiness | 4     |
| `/head`       | Home in department scope. Keep delegation, schedule, coverage, support and authorised finance links              | 4     |
| `/subhead`    | Home with delegated actions, current events and team exceptions                                                  | 4     |
| `/volunteer`  | Home in personal scope. Next assignment, supervisor, venue, check-in or kit action, tasks and help               | 4     |
| `/events`     | Event directory plus new `/events/[eventId]` workspace with named tabs                                           | 4     |
| `/roster`     | People directory with a person panel, membership history and event assignments                                   | 3     |
| `/tasks`      | Work → Tasks. Mine/team, list, board, due dates and selected task                                                | 6     |
| `/shifts`     | Work → Shifts. Calendar, attendance, replacements, overlap warnings and handovers                                | 6     |
| `/operations` | Operations inbox, requests, notices, stock, readiness and handovers                                              | 6     |
| `/incidents`  | Operations → Incidents. Reporting, owner, severity, escalation and history                                       | 6     |
| `/desk`       | Participants. Searchable list, participant detail, team and eligibility-aware actions                            | 5     |
| `/checkin`    | Event-bound gate mode. Keep `?mode=swag` compatible with the dedicated kit view                                  | 1, 5  |
| `/hackathon`  | Edition and campus workspace with stage navigation                                                               | 7     |
| `/judging`    | Direct judge queue and score sheet, scoped to the assigned campus and round                                      | 7     |
| `/mentor`     | Direct mentor queue with edition, campus and claim status                                                        | 7     |
| `/results`    | Selected event and result kind, publication history, certificates and prize handover                             | 7     |
| `/payments`   | Finance → Transactions. Scoped totals, filters and exports                                                       | 8     |
| `/refunds`    | Finance → Refund history. Independent permission and read-only details                                           | 8     |
| `/audit`      | Administration → Activity log. Filtered, paginated history and entity links                                      | 8     |
| `/sessions`   | Account → My sessions. Device details, expiry and revocation                                                     | 8     |

**Additional destinations.** Add `/support` inside the staff workspace for ticket queues and threads. Keep public `/tekron/support` separate. Route old `#support`, `#roster`, `#volunteers`, `#events` and `#event-…` links to the corresponding authorised screen. Use a client fragment handler because the browser does not send fragments to the server. Preserve bookmarks, notification targets, OAuth return paths, pinned tools and back-button behaviour.

## Access model

Use active festival memberships, delegation flags and event assignments as inputs. Compute actions for the **selected resource**. An action allowed in one department must never become a blanket permission across the festival. Multiple roles can be held simultaneously. Switching the visible context only narrows the view.

| Role                  | Default landing     | Allowed work to preserve or expose                                                                                |
| --------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| SRC 2nd Year          | Festival briefing   | Festival operations, senior appointments, overrides, disputes, emergency communications                           |
| SRC 1st Year          | Festival briefing   | Festival coordination and the appointments allowed by current policy. Preserve legacy `SRC` mapping to first year |
| Head                  | Department briefing | Own department events, staffing, schedules, results, payment status and delegated duties                          |
| Subhead               | Delegated work      | Department incidents, support and specifically delegated volunteer, gate, kit or hack-day duties                  |
| Volunteer             | My day              | Assigned duties, tasks, attendance, help, incident reporting and granted collection actions                       |
| Judge                 | Evaluation queue    | Assigned teams, conflict declaration, eligible score sheets and submission                                        |
| Mentor                | Mentor queue        | Permitted campus requests, claims and resolution                                                                  |
| Faculty coordinator   | Campus oversight    | Authorised campus submissions and score oversight                                                                 |
| Campus representative | Campus coordination | Authorised campus progress, reports and escalation                                                                |

**Policy decisions to record before rollout**

| Decision               | Recommended behaviour                                                                                                                         | Boundary                                                                                                                                                                                        |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scanner access         | Follow the staff manual. Require active explicit event assignment for scanning, including leadership, unless a separate exception is approved | Current SQL also recognises leadership and some delegation. Review existing operators and provision approved assignments before enforcement. Preserve separately governed platform-admin policy |
| Kit, meal and undo     | Evaluate each independently for the selected event or campus. Use a dedicated kit route state even if the operator can also scan              | Kit-only users receive no general participant search or scan privileges. Keep hackathon meal slots distinct from festival meal handover                                                         |
| Multiple roles         | “Remove role” affects the selected membership. “Revoke all Tekron staff access” is a separate privileged operation                            | Show the exact effect before commit. Deny full revocation if the actor cannot remove every affected grant. Preserve student accounts and other festivals                                        |
| Global access          | Preserve existing intentional festival-wide support, audit and refund-history exceptions for authorised roles                                 | Payment status, participant detail, scoring, exports and desk actions each require their own permission                                                                                         |
| Emergency override     | Default off. If approved later, require an explicit actor, event, reason, expiry and audit record                                             | No implicit gate bypass. No organiser refund execution or event-content publishing                                                                                                              |
| Operational thresholds | Agree staffing minima, incident deadlines, escalation recipients, report retention and peak test volume with operations                       | Until configured, show “Not configured” for unknown requirements. Never imply a readiness pass                                                                                                  |

## Backend design

Keep one Go application, the current router, PostgreSQL, SQLC, RLS, existing authentication, workers and shared pools. Use small services within the current modules. Introduce a read-only workspace service for cross-module summaries. Domain modules continue to own their writes.

| Area            | Existing repository location                                                                          | Implementation responsibility                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Access          | `services/backend/internal/modules/festauthz`, `fest/fest.go`, SQL functions and policies             | Membership resolution, role hierarchy, scoped actions and mutation checks             |
| Workspace       | Proposed `services/backend/internal/modules/staffworkspace`, existing `fest/*overview.go`             | Batch reads, summaries, navigation data, search and coverage                          |
| Staff work      | `stafftasks`, `staffshifts`, `staffincidents`, `fest/operations.go`, `support`                        | Shared eligibility and activity conventions, independent state transitions            |
| Participants    | `fest/desk.go`, `checkin`, `tekronreg`, `payment`                                                     | Scoped search, verified entry, restrictions, collections and financial status         |
| Competition     | `hackathon`, `judging`, `tekronresults`, `certificate`                                                | Campus lifecycle, evaluations, publication and fulfilment                             |
| Delivery        | `services/backend/internal/worker`, `notifications`, `sse`                                            | Transactional jobs, reminders, live invalidation and delivery observability           |
| Storage and API | `packages/database/prisma`, `services/backend/db`, `services/backend/api/openapi/openapi.yaml`        | Forward migrations, schema snapshot, queries and generated Go/TypeScript contracts    |
| Dashboard       | `apps/dashboard/app/(fest)/tekron`, `components/tekron`, `lib/tekron-fetch.ts`, `lib/tekron-staff.ts` | Shared shell, typed requests, query hooks, responsive screens and compatibility links |

### Proposed API contracts

Paths are relative to `/v1/staff` unless shown otherwise. Reuse current operations where possible. Add these contracts incrementally, checking each against the router, OpenAPI and dashboard dependency matrix.

| Operation                                                      | Behaviour and expected response                                                                                                                                                                    |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /workspace?festSlug=tekron`                               | Identity, active memberships, scopes, default context, permitted tools, next duties, unread count, priority counts, server time and access revision. Do not embed the full roster or ticket bodies |
| `GET /workspace/briefing`                                      | Selected scope and date, readiness, staffing gaps, upcoming work, actionable exceptions, freshness time and independently unavailable sections                                                     |
| `GET /search`                                                  | Validated term, types, scope and cursor. Return record ID, type, safe label, context and next cursor. Build links from an allowlist                                                                |
| `GET /roster/{id}/access`                                      | Selected membership, effective event permissions, expiry, other authorised memberships and affected duties                                                                                         |
| `PATCH /roster/{id}`                                           | Replace one role or transfer department using the expected revision and reason. Validate old and new grants, return final access and audit reference                                               |
| `POST /people/{userId}/revoke-access`                          | Revoke all permitted Tekron staff access atomically. Handle unlinked invitations by membership ID separately                                                                                       |
| `POST /roster/import/preview` and `POST /roster/import/commit` | Validate rows, duplicates and scope. Commit against a short-lived preview reference with conflict reporting and an idempotency key                                                                 |
| `GET /assignees`                                               | List eligible membership IDs by action, department, event and search. Revalidate when writing a task or shift                                                                                      |
| `GET /events/{id}/workspace` and `GET /gate/events`            | Return event summary, available tabs and individual scan, lookup, undo, kit and desk decisions. Return only usable events for the requested gate mode                                              |
| `GET /events/{id}/desk`                                        | Add opt-in pagination or a versioned list response. Include scoped counts, capacity and authoritative waitlist eligibility independent of the visible page                                         |
| `GET /inbox` and `GET /coverage`                               | Aggregate authorised tasks, requests, incidents, approvals and read states. Compare requirements, scheduled shifts and actual attendance per event and time interval                               |
| `GET /finance/summary`                                         | Return exact scoped totals in paise, counts by status, test/live split, date range and report time using the same filters as the transaction list                                                  |
| Existing write routes                                          | Keep domain handlers for timings, operations, shifts, attendance, check-ins, support, judging and publication. Extend commands with revisions, reasons and safe retry handling where applicable    |

### Contract and storage rules

- Replace `GenericObject` incrementally with named request, response, enum and error schemas. Start with access, gate, task, shift and participant flows. Map SQL nullable wrappers at the Go boundary. Use one JSON naming convention for new contracts. Keep old shapes behind adapters until all consumers move.
- Keep the existing authentication cookie and in-memory access token. Reuse `tekronFetch` and the existing React Query provider. Key private data by user, festival, effective scope and relevant record identifiers. Clear it on logout, revocation or account change. Cancel old requests when context changes.
- Use server-side filters and bounded pages with a stable sort plus ID tie-breaker. Return explicit totals or a separate summary. Keep a distinction between no records, insufficient access, stale data and an unavailable section. Export visible rows and all authorised matches through separately labelled actions.
- Use UTC timestamps in transport, IST in staff forms and displays, and database time for expiry. Define consistent error codes for invalid input, denied access, stale revision, conflicting assignment, duplicate claim and unavailable service. A conflict should offer reload and preserve unsaved edits.
- Validate each mutation against live membership and its target inside the transaction. Write the change, audit entry and required notification jobs together. Include actor, resource, scope, reason, request ID and safe before/after details. Never log ticket tokens, session credentials or private documents.
- Keep domain-specific statuses. Require expected revisions for contested edits, including schedule and result drafts. Prevent duplicates with appropriate constraints and idempotency keys. Recheck permissions on retries. Use bounded workers, request cancellation and pooled connections. Batch summary queries and check query plans with representative data.
- Use forward-only migrations. Inspect existing versions, constraints, expiry fields and triggers first. Do not edit an applied migration. Backfill in bounded batches, compare old and new reads, and reconcile ambiguous memberships before enforcing constraints. Test RLS and grants under the runtime database role. Keep compatibility columns through rollback.

### How to ship each item

1. Reproduce the current journey with a role-specific fixture. Record the existing route, response shape, permissions, required audit records and mobile behaviour.
2. Define the success, denial, conflict and retry cases in a contract test. Add the smallest compatible database change and service implementation. Compare existing and new reads on the same fixtures.
3. Connect one screen to the typed contract. Reuse the shared components as they become available. Include a loading state, an action result and recovery from failure. Verify old bookmarks.
4. Run the relevant tests below. Attach the changed contract, migration notes, desktop and mobile evidence, rollout setting and rollback procedure to the review.
5. Demonstrate the acceptance case. Record who accepted it, which revision was tested and any remaining limitations before moving the workflow to the next cohort.

## Implementation backlog

### Phase 1 · Access and reliability

**Outcome** — A staff member can trust the role, event access and action result shown on screen.

- [ ] **1.1 Establish the baseline.** Capture the current route and permission matrix. Reproduce the staff check-in, management, operations and regression failures. Add separate fixtures for assigned scanners, unassigned leads, kit-only volunteers, multiple roles, delegated subheads and expired assignments. Update stale labels and mocks only after testing the intended behaviour. Resolve lint errors in roster, mentor and hackathon and remove unused home roster logic.
- [ ] **1.2 Fix role changes.** Replace `handleSaveRole` in `staff/roster/page.tsx` with a single transaction supported by `fest/fest.go`. Lock the affected records, authorise both sides, validate department and role, preserve legitimate additional memberships and return the committed state. Make repeat requests safe. Preserve existing phone visibility. Handle users without a linked account.
- [ ] **1.3 Fix revocation and senior protection.** Show exactly which roles, assignments and future duties remain. Lock a common festival record before counting senior organisers and changing membership. Protect the last active senior SRC under simultaneous changes. On full revocation, deactivate affected memberships and event grants, invalidate staff context, flag uncovered duties and retain audit history. Keep ordinary role removal distinct.
- [ ] **1.4 Unify gate decisions.** Align `festauthz/policy.go`, `tekron_gate_allowed`, the event list, role overviews, scanner and menu. Model explicit scan, lookup, kit and undo separately. Fix both volunteer kit links, reject an invalid requested event without falling back to another event, and check expiry at action time. Until the assignment transition is approved, preserve existing server permissions and keep the explicit-assignment restriction on scanner navigation.
- [ ] **1.5 Fix assignment selection.** Replace festival-wide highest-role selection in tasks and shifts with an eligible membership chosen in the requested department. Check the target event assignment where required. Expose the same eligibility to the UI and validate it again on write. Retain distinct rules for assigning a task, scheduling a shift and reporting an incident.
- [ ] **1.6 Protect contested updates.** Add revision checks to event timings and draft results. Compare the stored version, return a conflict on mismatch, and write notices only after a successful change. Show users the latest values and their unsaved changes. Confirm the existing shift overlap lock and task version protections remain intact.
- [ ] **1.7 Repair navigation and failed actions.** Point roster links at the real directory, honour search filters and record links, propagate event and result kind after promotion, surface mentor claim failures, and clear old campus rows on scope change or denial. Give authorised timer and meal operators a narrow entry point without submission access.

**Acceptance** — Force a failed role replacement and verify the entire prior state survives. Race two final-SRC removals and retain at least one senior. A kit-only volunteer reaches the correct kit form with zero participant-list requests. An expired assignment cannot scan. A person with two departments can receive work in the intended one. Concurrent timing edits produce one winner and one visible conflict. All 18 staff test failures have passing replacements or fixes preserving their original assertions.

### Phase 2 · Shared workspace and design system

**Outcome** — One authenticated shell loads the current context and gets each user to a valid action.

- [ ] **2.1 Build workspace reads.** Resolve the selected festival once. Return identity, eligible scopes and summary data through a typed bootstrap. Use batched reads and bounded data. Add a separate briefing query for costly counts. Give navigation stable tool IDs so pinned links survive URL migrations.
- [ ] **2.2 Consolidate client state.** Add typed staff hooks for context, briefing, search, entity lists and commands. Consolidate the layout, home and `StaffDay` polling. Invalidate affected records after mutations. Revalidate on reconnect, focus and access changes. Use the existing live update facility where it can enforce scope. Fall back to visibility-aware polling with backoff.
- [ ] **2.3 Build the shell.** Desktop gets a collapsible navigation rail, breadcrumb, clear scope selector, global search, IST clock, notifications and account controls. Mobile gets Home, up to three relevant actions and All tools. Keep favourites, light/dark preference, keyboard search and a visible connection indicator. Announce access loss and clear restricted content immediately.
- [ ] **2.4 Build shared components.** Extend `components/tekron/staff/ui.tsx` and `workspace.css` with semantic colours, typography, spacing, status labels, filters, accessible tables, mobile cards, drawers, forms, activity history, confirmation dialogs and loading/error/empty states. Remove page-specific styling overrides as each page migrates.
- [ ] **2.5 Build search and saved filters.** Search authorised participants, ticket codes, teams, events, staff, tasks, shifts, incidents, support cases and payment references. Debounce input, cancel old requests, paginate results and open the exact record by stable ID. Keep filter and sort state in the URL where safe. Never put private tokens or raw sensitive search terms in shared URLs. Scope saved views to the account and festival.
- [ ] **2.6 Build accessible interaction states.** Restore keyboard focus after dialogs, support Escape and keyboard navigation, announce scan and save outcomes, respect reduced motion and distinguish status with text and icons. Use at least 44-pixel touch targets for primary mobile actions. Avoid relying on colour or sound alone.

**Acceptance** — A cold staff entry makes one workspace request without separate per-page role lookups. Opening search does not fetch five full collections. Identically named tasks open the correct record. An account switch never displays the previous account’s data. Test keyboard-only navigation, both themes, mobile and desktop, loading, offline, forbidden and retry states.

### Phase 3 · People and staffing

**Outcome** — An organiser can staff an event from one directory and see the effect of every change.

- [ ] **3.1 Directory and detail.** Search by name, email, role, department, campus, active status and expiry. Group memberships by person while preserving unlinked invitations. Show permitted contact fields, roles, assignments, availability, attendance, tasks and access history in a drawer with a full-page mobile equivalent.
- [ ] **3.2 Guided assignment.** Find or invite by email → choose role → choose department or campus → select events → choose permitted duties → set expiry and optionally a shift → preview → save. Preselect the current event when launched from Events. Offer only valid targets from the server. Surface duplicate roles and scheduling conflicts before commit.
- [ ] **3.3 Permissions editor.** Show an event-by-action grid with effective access, its source and expiry. Provide role replacement, department transfer, delegated volunteer management, temporary access and separate revocation actions. Show the remaining rights and any duties needing reassignment. Record every delegation change.
- [ ] **3.4 Bulk actions.** Support CSV import, multi-select event assignment, shifts and tasks. Preview valid, duplicate, denied and conflicting rows. Revalidate on commit, cap batch size, return per-row outcomes and allow retry of failed rows without duplicating successful ones. Send notifications once per intended action.
- [ ] **3.5 Data changes.** Reuse `fest_members` and `event_staff`. Inspect nullable department uniqueness before adding a duplicate guard. Deduplicate only after a reviewed mapping. Reuse existing event deadlines. Add membership-level expiry only where needed and enforce it in all readers, policies, functions and workers. Add indexes for actual festival, user, department and active-assignment queries.

**Acceptance** — A head can preview and assign an eligible volunteer but cannot act outside their department. An expired grant stops working without a background job. Repeating an import creates no duplicate membership or notice. A role transfer shows uncovered shifts and preserves unrelated access.

### Phase 4 · Home, readiness and Events

**Outcome** — Staff open Home to answer “What needs my attention now?” and keep their selected event as they work.

- [ ] **4.1 Replace the dashboard hierarchy.** Compose one briefing from eligible widgets. SRC sees attendance, live events, critical incidents, unstaffed events, department readiness, approvals, payment exceptions and emergency communication. Heads see department readiness, absences, shifts, overdue tasks, incidents and requests. Subheads see delegated controls and operational exceptions. Volunteers see next duty, venue, supervisor, time, primary action, announcements and Help. Judges and mentors open directly into their queues.
- [ ] **4.2 Add lifecycle views.** Preparation emphasises setup and staffing. Event day emphasises gate status, queues, attendance and escalation. Post-event emphasises results, certificates, reports and reconciliation. Compute the suggested mode from the relevant schedule and allow a visible manual switch. A view mode never changes permissions.
- [ ] **4.3 Add readiness and coverage.** Define per-event requirements by time range and duty. Show required, scheduled, present, absent and missing staff by event and department. Keep scheduled coverage distinct from live attendance. Add owner, deadline and evidence to checklist items. Link gaps to the filtered assignment screen. Reuse current checklists and add structured coverage requirements only where needed.
- [ ] **4.4 Build the event workspace.** Use Overview, Schedule, Participants, Staff, Gate, Operations, Results and Activity tabs. Hide unauthorised tabs. Preserve event context in links, drawers and back navigation. Show capacity, registrations, live occupancy and freshness separately. Share staffing and participant components with their primary screens.
- [ ] **4.5 Consolidate timing edits.** Move authorised timing changes out of the separate SRC and Head dashboards. Show old/new IST values, registration windows, mandatory reason, affected audience and queued notification count. Preserve read-only event definitions and existing CMS rules for sponsors, FAQs and schedule items. Distinguish event-linked times from independent programme items.
- [ ] **4.6 Migrate links safely.** Compare each existing role dashboard’s figures and actions with the new briefing. Keep working links to legacy screens for Phase 5–8 functions. Migrate server-produced attention links, notifications and menu pins. Retire role pages only after parity and redirect tests.

**Acceptance** — A volunteer reaches their next permitted duty with one action from Home. A head locates a staffing gap and opens the relevant assignment form without selecting the event again. A schedule change appears on public and participant surfaces and queues each intended notice once. Old role bookmarks resolve to the correct scope.

### Phase 5 · Participants, gate and collections

**Outcome** — A busy gate operator can verify entry quickly while a manager resolves exceptions from the same event.

- [ ] **5.1 Paginate the desk.** Replace full-roster refreshes with indexed event search, cursor pages and independent counters. Support name, team, ticket and registration filters. Calculate the first eligible waitlist entry, occupancy and capacity on the server across all records. Retain existing desk cooldowns and eligibility rules.
- [ ] **5.2 Build participant detail.** Display authorised registration, ticket state, team, payment status, entry history, kit and meal collection, restrictions, support and certificates. Give each section an access check. Keep resend, promotion, exit, meal and entry-review actions. Show reason, expected effect and recorded outcome. Preserve two-person entry review.
- [ ] **5.3 Build mobile gate mode.** Use a persistent event and gate label, full-screen camera, torch where supported, manual lookup, clear success/duplicate/wrong-event/ineligible states, large text, optional sound and vibration, a short recent history and reasoned undo for authorised operators. Release the camera on close or context change.
- [ ] **5.4 Separate collections.** Kit pickup accepts a permitted identifier and confirms eligibility before marking handover. Enforce single issue and required prior check-in. Keep festival meals and hackathon meal-slot claims independently validated. Show the previous issue time when permitted. Do not expose unrelated participant fields.
- [ ] **5.5 Preserve offline safety.** Keep the existing in-memory limit of 50 pending scans, deduplicate, bind pending work to operator, event and gate, warn before leaving and require online verification in order. Show “Pending verification” until the server confirms. Recheck access after reconnect. Never cache staff responses, credentials, ticket tokens or private page payloads in the service worker. Restrict static caching to actual public assets.
- [ ] **5.6 Add live attendance.** Distinguish registrations, unique admissions and current occupancy after exits. Provide event and gate breakdowns with last-successful update. Detect stale connections and reconcile from the database after reconnect.

**Acceptance** — Two devices scanning the same ticket produce one admission. Duplicate kit or meal claims produce one recorded issue. A network timeout cannot show a false admission. Test wrong event, revoked access, self-check-in, missing camera permission, queue capacity, recovery and undo. A participant outside the first 200 rows is searchable. Filtering never changes waitlist order.

### Phase 6 · Work, operations and support

**Outcome** — Staff can take ownership of an issue, coordinate a response and see the full history without copying details between screens.

- [ ] **6.1 Shared work controls.** Add Mine/Team, event, department, status, due date, severity and assignee filters where applicable. Give each record a stable link and detail drawer. Use cursor pagination for tasks, shifts, incidents and operations. Show counts independent of the loaded page. Preserve existing activity and attendance records.
- [ ] **6.2 Tasks.** Offer list and Kanban views, deadline calendar, priority, checklists, dependencies, overdue indicators and bulk assignment. Detect dependency cycles. Show why a task is blocked. Provide keyboard alternatives to dragging, validate status transitions on the server and restore the previous state after conflicts.
- [ ] **6.3 Shifts.** Build a daily and weekly schedule with attendance, uncovered intervals, drag-and-drop rescheduling, keyboard editing, break requests, substitutions and handover notes. A replacement request identifies the original duty, checks the replacement’s scope, availability and overlap, then changes the assignment atomically on approval. Keep the existing supervisor and attendance audit trail.
- [ ] **6.4 Operations inbox.** Provide Urgent, Requests, Resources, Readiness, Communication, Support and Handovers queues. Reuse the nine existing operation types for notices, urgent broadcasts, checklists, inventory, handovers, help, breaks, approvals and replacements. Surface unread acknowledgements, quantities, owners, age, due time and state. Restrict festival-wide emergency actions to permitted operators.
- [ ] **6.5 Incidents and escalation.** Preserve severity, reporting scope, assignment and immutable timeline. Link incidents to follow-up tasks without duplicating the case. Retain existing critical notifications. Add deadline-based escalation for unresolved items with an explicit recipient chain, deduplication and stop conditions on acknowledgement or resolution.
- [ ] **6.6 Support.** Move threads out of Home into a dedicated queue. Support owner assignment, request status, participant context, replies, waiting-for-user, resolution and follow-up task creation. Retain public ticket-token access and separate private operational notes from participant-visible replies. Deep-link directly to the selected ticket.
- [ ] **6.7 Data and worker changes.** Keep `staff_tasks`, `staff_shifts`, `staff_incidents`, `staff_operations` and support tables as the records of truth. Add dependency/checklist relations, replacement references, task source links and escalation delivery records as needed. Derive inbox rows from the source records. Use the current job queue for reminders and bounded delivery retries.

**Acceptance** — A replacement cannot be double-booked. Two managers editing the same item see a conflict instead of a lost update. A critical incident generates one intended escalation per stage. A resolved issue stops pending reminders. A support reply appears in the correct participant thread without exposing internal notes. All open work remains reachable beyond the first page.

### Phase 7 · Hackathon, judging and results

**Outcome** — Organisers run each competition stage in one edition and campus context. Specialist staff get only the relevant tools.

| Stage               | Implementation and validation                                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Setup               | Select current or authorised edition dynamically. Configure campuses, problem statements, deadlines and rubrics. Validate festival, campus, event and department linkage |
| Registration        | Show registered teams, eligibility, missing steps and direct-entry approvals with actor, reason and history. Preserve edition-wide participant uniqueness                |
| Round 1 submissions | Track missing, submitted, late and locked entries. Retain draft deadlines, time-limited overrides, export scope and targeted reminders                                   |
| Judging             | Show workload, uncovered entries, conflicts, incomplete evaluations and deciding reviews. Keep judging separate from organiser access                                    |
| Shortlist           | Preview ranking, incomplete scores, eligibility and cutoff ties. Promote to a draft and link to the precise event and result kind                                        |
| Round 2             | Track confirmations, check-in readiness, attendance and submission eligibility. Keep campus reports and deviation escalation visible to permitted roles                  |
| Hack day            | Provide a server-timed phase clock, twists, demo scheduling, mentor requests, meal windows, claims and audience-specific broadcasts                                      |
| Final results       | Review final scores, conflicts, appeals, publication, withdrawals, certificates, points, prizes and winner logistics with independent permissions                        |

- [ ] **7.1 Split the large page by stage.** Extract edition and campus selectors, stage modules and typed queries. Persist edition, campus, stage and round in the URL. Cancel superseded requests and reset dependent selections, modals and data when the scope changes. Show a cross-campus comparison only to permitted organisers.
- [ ] **7.2 Separate operator access.** Give timer, meals, reports, mentor and oversight roles their own scoped endpoints or projections. A volunteer can issue an authorised meal without seeing submissions. A campus representative can file reports. Remove the hardcoded mentor edition. Handle competing mentor claims, stale state and failed resolutions visibly.
- [ ] **7.3 Complete the judge workflow.** Preserve assignment checks, conflict declarations, reassignment, locked rubric, score revisions, unsaved remarks and duplicate-submit protection. Show save state, progress, outstanding reviews and unresolved score differences. Audited reopening must invalidate affected readiness until reconsidered.
- [ ] **7.4 Connect promotion and publication.** Carry event ID, campus, kind and draft revision into Results. Show team or participant selection, ranks, labels, points and prize notes. Prevent stale or ambiguous drafts from publishing. A promotion produces a draft only. Publication, withdrawal with a reason, corrected versions, certificates, points and handover must remain consistent and retry-safe.
- [ ] **7.5 Finish logistics and communications.** Track appeal deadlines, owner and resolution, winner document checks, accommodation and travel status, campus reports and targeted broadcast delivery. Restrict sensitive documents and omit join codes and private identifiers from routine exports. Preserve the participant’s existing appeal and document submission path.
- [ ] **7.6 Validate the migration.** Check deployment history for `20261229164500_tekron_hackathon_full`. Compare the 22 hackathon tables, policies, functions and triggers with a freshly migrated database. Apply corrections through a new migration where earlier versions have been applied. Re-run the cases in `docs/audit/TEKRON_HACKATHON_AUDIT.md`.

**Acceptance** — Rehearse two campuses and two rounds, including rapid campus switches, a missing submission, conflicted judge, late override, tied cutoff, two simultaneous mentor claims, duplicate meal attempt, appeal and re-publication. No stale campus data appears. An unpublished draft cannot become visible publicly. Repeated publication never duplicates points, certificates or winner records.

### Phase 8 · Finance, administration and release

**Outcome** — Managers can reconcile numbers and activity, and operations can safely recover from a failed rollout.

- [ ] **8.1 Reporting correctness.** Add authoritative filtered totals across all matching records for captured, pending, failed, refunded and refund-pending payments. Separate live and test money explicitly. Distinguish gross captured from net after refunds. Share definitions and event scope across Home, Finance, exports and reports. Mark unavailable totals as unavailable. Leave amounts in integer paise until display.
- [ ] **8.2 Finance views.** Keep payment and refund permissions independent. Add search, event, date, gateway, test/live, status and pagination. Show reconciliation references and pending exceptions. Preserve read-only organiser controls and the existing provider workflow. Never automatically resubmit uncertain transactions.
- [ ] **8.3 Activity and sessions.** Add audit filters for actor, action, scope, record and date, with authorised before/after fields and related links. Show current device, other devices, last available activity and expiry. Require confirmation before revocation and handle revoking the current session correctly. Keep session revocation separate from staff membership revocation.
- [ ] **8.4 Reports and exports.** Provide attendance, volunteer coverage, tasks, incidents, support, competition and finance reports. Show scope, time zone, generation time and test-data status. Use bounded or streamed exports, neutralise spreadsheet formulas, authorise downloads and audit sensitive exports. Optimise measured slow queries with targeted indexes.
- [ ] **8.5 Release preparation.** Run the rehearsal below. Update staff manual, quick-start cards, escalation contacts, onboarding, test fixtures, architecture notes and support procedures. Retire unused overview APIs, CSS and adapters only after monitoring shows no remaining callers and rollback is no longer dependent on them.

**Acceptance** — Reconcile more than 200 transactions with mixed live and test payments, refunds and multiple departments against independent fixture totals. Verify limited refund access without payment access. Confirm revocation behaviour, audit scope, export contents, failed job recovery and a rehearsed rollback.

## Participant impact

The integration and regression plan covers all 11 existing public and participant pages. Keep their public URLs and registration journeys compatible. The table distinguishes changes from regression checks.

| Route                       | Planned change or safeguard                                                                                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/tekron`                   | Preserve the festival landing page, branding, public events, sponsors and FAQs. Offer an authorised staff shortcut after context is known without requiring staff data for anonymous visitors |
| `/tekron/[slug]`            | Reflect approved timing, registration windows, capacity and published results. Keep hidden events, drafts and operational notes private                                                       |
| `/tekron/schedule`          | Refresh affected event-linked entries and calendar exports after timing changes. Preserve independent CMS items and IST display                                                               |
| `/tekron/sign-in`           | Preserve the current login and validated return path to the selected tool or event. Test expired sessions and denied access                                                                   |
| `/tekron/register/continue` | Regression-test resume after login, team creation, joining, payment and repeated intent completion. Preserve existing registration semantics                                                  |
| `/tekron/me`                | Show authoritative ticket, registration, schedule, certificate and points changes after authorised staff actions. Preserve cancellation, profile and QR workflows                             |
| `/tekron/p/[token]`         | Verify that public profiles continue to show only their intended public fields. No staff permissions, activity or internal contact details                                                    |
| `/tekron/support`           | Ensure staff replies and status changes reach the correct conversation. Preserve private token handling and prevent internal notes from appearing                                             |
| `/tekron/hackathon`         | Resolve the selected or current edition consistently. Display published campus information, deadlines and announcements only                                                                  |
| `/tekron/hackathon/me`      | Refresh eligible team state, deadlines, mentor requests, submissions, confirmed shortlist, appeals and winner steps. Keep draft rankings, private scores and other teams’ documents hidden    |
| `/tekron/leaderboards`      | Verify publication, withdrawal and corrected results update public rankings consistently. Exclude drafts and double-counted points                                                            |

Public cache invalidation must follow committed schedule and publication changes. Preserve the existing participant visual identity. The new staff theme stays within the staff layout.

## Verification

### Test matrix for every relevant release

| Scenario        | Required evidence                                                                                                                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Role and scope  | All nine roles, legacy SRC, no role, mixed roles, archived or expired membership, same and different departments, event-only grants, campus boundaries and platform administration                             |
| Data protection | Direct API calls and deep links enforce the same restrictions as navigation. Test restricted-role RLS, access loss mid-session, sign-out, account switching, logs, service-worker cache and exports            |
| Concurrency     | Simultaneous role replacements, senior removal, schedule edits, shift overlaps, incident updates, duplicate scans, kit/meal claims, mentor claims, scoring, promotion and publication                          |
| UI              | Keyboard, focus, screen-reader announcements, slow connections, retry, loading, empty and error states, light and dark themes, small phones, tablets and desktop                                               |
| End to end      | Invite → assign → shift → check-in → handover. Incident → escalation → follow-up → closure. Submission → score → publish → certificate. Timing edit → public schedule → notice                                 |
| Scale           | Test search and counts beyond 200 rows, operations beyond 500, large event rosters, scans at concurrent gates, worker backlog and repeated reconnects. Measure request counts, query plans, latency and memory |
| Compatibility   | Existing menus, old deep links and fragments, pinned tools, notification URLs, participant flows and old response shapes during migration                                                                      |

### Engineering checks

Follow the root `AGENTS.md` and `apps/dashboard/AGENTS.md`. Read the applicable dashboard contract, screen specifications, API dependency matrix and installed Next.js guidance before screen work. Keep migration slices small. Go code should use explicit dependencies, typed structures, context-aware I/O, bounded concurrency, resource cleanup and checked errors. Reuse the current pools and clients.

From `services/backend`, regenerate changed contracts and queries before the final Go checks. Refresh `db/schema.sql` from the migrated disposable database when storage changes.

```sh
make lint-openapi
make generate-api
make sqlc-generate
gofmt -s -w .
go vet ./...
go test -race -count=1 ./...
go test -race -count=1 -run '^TestOpenAPIRouteParity$' ./internal/http/server
make test-integration
```

For every changed hot path, parser or concurrency-heavy package, add a relevant `Benchmark*` and run `go test -bench=. -benchmem ./<pkg>` against that package. Compare allocations, timings and query counts with the recorded baseline. Attach clean race output to the change. Report skipped tests and blocked checks separately.

Use a disposable migrated PostgreSQL database, PgBouncer and isolated test accounts. Configure `DATABASE_URL`, `DIRECT_DATABASE_URL`, `ADMIN_DATABASE_URL` and `HACKATHON_TEST_DATABASE_URL` for the appropriate suites. Include pgTAP, role-restricted SQL tests, task/shift/incident integrations, gate restrictions, payment adapter tests and worker delivery to a test sink. Do not run destructive fixtures against live data.

From `apps/dashboard` run the scoped checks, then the complete suite and production build.

```sh
pnpm run typecheck
pnpm exec eslint 'app/(fest)/tekron' components/tekron
pnpm exec vitest run tekron hackathon
pnpm run test
pnpm run build
```

From the repository root run `pnpm exec playwright test --config tests/e2e/tekron.config.ts`. The current configuration uses a fixture API and blocks service workers. Extend it with staff role scenarios, then run separate browser tests against the migrated Go backend, including a service-worker-enabled run, camera device tests and a real reconnect rehearsal. Inspect unhandled browser and test errors even where the existing runner ignores them.

### Proposed acceptance targets

These are design targets to calibrate in staging, not measured results or release promises.

| Measure                           | Target                                                                                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Assigned volunteer → primary duty | One action from Home, with the correct event already selected                                                                                                             |
| Staff initialisation              | One workspace bootstrap per cold context, no repeated festival/role fetch per mounted panel                                                                               |
| Search and paging                 | Default 25 results, maximum 100 per page, stable cursor, no whole-roster browser search                                                                                   |
| Data correctness                  | No missing or duplicate fixture records across stable pages. All summaries reconcile with full authorised datasets                                                        |
| Gate and collections              | Zero false offline admissions, zero duplicate admissions or collections in concurrency tests                                                                              |
| Staging performance               | Establish baseline and agreed peak load first. Initial targets are p95 under 500 ms for scoped search and under 750 ms for server-confirmed admission on the test network |
| Eligibility                       | Zero out-of-scope records or actions in the role matrix. All critical workflows pass on mobile and desktop                                                                |

## Rollout

1. **Prepare.** Record the chosen commit, uncommitted changes included in the build, migration history, API versions, current error rates and existing permissions. Identify approved gate operators. Back up and rehearse restore on a sanitised staging copy.
2. **Expand.** Deploy compatible schema additions and new read contracts first. Deploy worker support before emitting new job types. Backfill, compare counts and permissions, and resolve discrepancies. Do not run both old and new write paths for one action.
3. **Pilot.** Use per-workflow rollout flags for Home, People, Events, Gate, Work, Competition and Finance. Start with test accounts, then one department and one campus. Demonstrate each milestone to operations, including volunteers, judges and mentors. Run a full dress rehearsal before enabling live entry.
4. **Switch.** Enable the reviewed workflow, keep legacy links resolving, watch denial rates, conflicts, stale screens, queue age, scan failures, database saturation, duplicate attempts and reconciliation mismatches. Keep a named duty owner and a known working fallback for each workflow.
5. **Recover if needed.** Pause a workflow on access leakage, incorrect admission, duplicate awards, wrong-campus actions or material report discrepancies. Disable the affected UI flag, preserve committed records and audit history, keep corrected access controls active, reconcile uncertain writes and resume only after retesting. Roll forward with corrective migrations if newer data cannot be represented safely by the older schema.
6. **Retire.** After parity, adoption and rollback checks, remove obsolete dashboard implementations, stale routes, repeated role checks and temporary adapters. Update the staff manual and training links. Document remaining limitations and actual performance.

### First implementation review

The first review should demonstrate one complete change on the existing roster screen before the broader visual redesign.

- [ ] Show a person with multiple roles and two event assignments.
- [ ] Preview a role replacement, commit it once and verify the resulting access and audit entry.
- [ ] Simulate a failed replacement and show that neither the old role nor its grants were lost.
- [ ] Compare removing one role with revoking all Tekron access, including the final senior protection.
- [ ] Show an assigned scanner, a kit-only volunteer and an unassigned organiser opening their correct action or denial screen.
- [ ] Present passing frontend, database and race checks for this slice, with any environmental gaps explicitly identified.

**Completion criterion.** The redesign is complete when all 21 staff pages have a verified destination, every retained action has a scoped server check, participant-facing changes have passed regression tests, reports reconcile, and the rollback and festival-day rehearsals have succeeded.
