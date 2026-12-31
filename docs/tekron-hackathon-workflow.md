# Tekron hackathon · Registration to closeout

**Operations and release checklist for NST Events** · Reviewed against the local `tekron` worktree on 30 December 2026. Use this runbook with the lifecycle migration and matching API and dashboard builds. Live campus configuration, database policies, delivery and venue devices still need rehearsal.

## What the organiser sees

Open `/tekron/staff/hackathon` and select an edition. Give SRC an all-campus summary and campus heads their own campus. Each campus advances independently. Keep the edition active until the last campus finishes appeals and winner logistics.

Show one row per campus with its current phase, the next deadline in IST, the responsible person, teams ready out of teams expected, unresolved exceptions and one main action. Clicking an exception should open the affected records with the campus, round and filters preserved. Staff should never need to copy a database ID or call an API to run a round.

For example, a judging lead might see **Pune · Round 1 · 42 of 45 teams reviewed**. Two teams need a third review and one needs a replacement judge. The main action is **Assign missing reviews**. Publishing stays unavailable until every required review is valid. Hyderabad can continue if its own checks pass. The numbers here are illustrative.

The participant hub at `/tekron/hackathon/me` should show the corresponding next action, who can perform it, the exact deadline, the last confirmed save and a support link that includes the team and campus. Members see progress even when only the leader can act. Give every final submission a server timestamp and receipt.

## Operating rules to confirm before opening registration

The 12-hour event includes check-in, briefing, development, upload and demos. Delhi NCR, Pune, Bangalore and Hyderabad compete. Pune also hosts the showcase. Treat the schedule and problem statements as unconfirmed until staff publish them.

1. In **Overview → Schedule in IST**, save the edition as a draft. Leave unknown dates blank. On an existing active edition, review the registration and pitch dates after migration. The migration leaves active dates in place.
2. Set the full campus event start and end in **Staff → Events**. In **Link or edit a campus**, set the development start and upload cutoff separately. The build and upload window is capped at eight hours and 30 minutes. The public timeline uses the linked event for the full campus day and the published festival for the Pune dates.
3. Use **Broadcasts & PS** to prepare briefs in a draft. Activating the edition makes the saved briefs public. You can also activate with no briefs and publish them later. Changes to an active edition are public immediately.
4. Complete the schedule and link all four published team events before choosing **Check setup and activate**. Check the participant page and calendar against the backend times. Downloaded calendar files are snapshots. Download a new one after a schedule change.
5. Keep the edition active through results, appeals and logistics. Once archived, the campaign page still shows published winners and the team workspace closes.

| Decision | Recommended default |
|---|---|
| Shortlist capacity | Set the target for each campus before scoring. Count any direct entry against the total seat budget. If fewer teams qualify, publish only eligible teams and document the smaller field. |
| Direct entry | Require SRC approval, reason, verified roster and RSVP. Enforce one per campus transactionally. Preserve its history even after RSVP or withdrawal. |
| Reserve teams | Record the ranked reserve order. Offer an expired or declined place to the next eligible team with an explicit response deadline. Never replace an accepted team silently. |
| Ties and disagreements | Use the published rubric and tie procedure. Two valid reviews are the baseline. The current default requires a third review for a spread over 20 points. A cutoff tie is a separate decision. Record how it was resolved. |
| Attendance | Check in individuals. The current final submission rule requires at least one active checked-in teammate. Show exactly which members qualify for attendance-based awards. |
| Awards and appeals | Publish one first-place team per campus unless the announced rules change. The current appeal default is 120 minutes after each publication. Hold irreversible pass, accommodation and prize handovers until appeals are settled. |
| Build time | Use one server deadline shared by every screen. If the advertised 12 hours are all build time, provide 720 minutes. Define whether the final upload window is inside or after that interval before publishing dates. |

## Who owns each step

Assign a named primary and backup to each responsibility before launch. These are duties mapped to existing permissions. Keep judges independent of competing teams.

| Duty | Responsibility | Where to work |
|---|---|---|
| Central SRC | Edition settings, judge coverage, exceptions, approvals, appeals and final reconciliation | Hackathon command center and Results |
| Campus head | Event readiness, registration support, shifts, physical venue, local clock, demos and handoffs | Campus overview, Participant desk, Shifts and Hack day |
| Team leader and members | Registration, roster, accessible project links, RSVP, attendance and winner details | Campus event and participant hub |
| Gate, meal and kit volunteers | Verify individual eligibility, record each claim once and route exceptions to the desk | Check-in, Hack day and kit pickup |
| Mentors and campus reps | Claim and resolve help requests, report unresolved venue issues and hand off open work | Mentor queue, Operations and campus reports |
| Judging lead and judges | Assign coverage, declare conflicts, submit independent reviews and resolve missing scores | Hackathon judging controls and judge queue |
| Results and logistics leads | Verify published recipients, certificates, private documents, passes, accommodation and signed handover | Results and Logistics |

## Run the event

| Step and owner | Work to perform | Evidence required to move on |
|---|---|---|
| 1. SRC prepares the edition | Start in draft. Link each campus to a distinct team event in the correct festival and department. Check the public slug, registration settings, team sizes, capacity, venue, check-in window and certificate settings. Set Pune local and the other three campuses outstation. | An ordinary student can open every intended event. No campus points to another event. All deadlines are valid and shown in IST. |
| 2. Campus heads staff the venue | Assign time-limited duties, shifts and backups. Test scanners, power, Wi-Fi, alternate connectivity, help desk, meal quantities, kits, rooms and demo devices. Confirm judges can sign in and see only their assigned work. | Every active station has a trained operator and backup. Test scans, claims and support escalation succeed. |
| 3. Students register | Begin at `/tekron/hackathon`. Choose a campus, sign in, create or join a team and complete individual registrations. Show pending, waitlisted, registered and cancelled states separately. Give incomplete teams a missing-member list. | One active team per student per edition. Only confirmed members count toward team size. Resolve duplicate accounts and incomplete registrations before the deadline. |
| 4. Leaders submit Round 1 | Select an available problem, save the problem summary and Agentic AI approach, then supply an HTTPS presentation link. Test access as a reviewer. Explicitly submit and verify the receipt. Remind draft-only teams before close. | Reconcile submitted, missing, exempt and withdrawn teams. The existing late override is limited to an existing draft for 30 minutes while the phase still permits submission. Decide exceptions before advancing. |
| 5. Judging lead runs Round 1 | Freeze the rubric. Open evaluation, allocate two distinct cross-campus judges per submitted team, collect conflict declarations and replace conflicted judges. Rerun allocation for missing or deciding reviews. | No missing reviews, unresolved score spreads, cut-off ties or invalid eligible selections. An incomplete assignment run can roll back the entire batch. Check coverage by campus. |
| 6. SRC publishes the shortlist | Promote the chosen count to a SHORTLIST draft. Review names, campus, ranking, exceptions and capacity in `/tekron/staff/results`. Publish once. Notify selected and non-selected teams. Review appeals and communicate decisions. | The published list matches participant status. A draft alone never grants access. A changed score requires rechecking and promoting the latest ranking. |
| 7. Leaders RSVP | Confirm or decline by the deadline. Send reminders to outstanding teams. Fill released seats from the approved reserve order. Freeze and distribute the final roster to the relevant campus staff. | Every invited seat is accepted, released or explicitly left empty. No duplicate direct entries. Every admitted team has an eligible roster. |
| 8. Gate opens | Use `/tekron/staff/checkin`. Verify the event, team qualification, RSVP, registration and individual ticket. Reject duplicates and direct disputed cases to the desk. Scan each attendee, then issue kits separately. | Reconcile individuals checked in against confirmed teams, including no-shows. The current event gate opens one hour before event start. Align the physical queue with that window. |
| 9. Campus head starts the build | Run opening and problem briefing. Confirm the server deadline before starting. Release any twist only at its scheduled time to eligible attendees. Route help to `/tekron/staff/mentor`, track issues and use meal windows with one claim per person per slot. | All screens agree on time. The next shift receives outstanding issues, inventory counts, queue sizes and owners. |
| 10. Leaders submit final work | Save the HTTPS repository link and the announced demo assets. Capture a commit reference for judging. Check link access and confirm the submission before moving to demos. | Every qualified team has a final receipt, a documented withdrawal or a resolved exception. Never advance while an approved extension still needs an open phase. |
| 11. Judging lead runs demos | Publish team, time, room, panel and backup order. Allocate Round 2 reviews to same-campus judges, replace conflicts and complete deciding reviews. Record no-shows and rescheduled demos. | Every required review is complete and current. Confirm a valid attendance record for each proposed winning team. |
| 12. SRC publishes finals | Promote the approved winner count into a FINAL draft. A second reviewer checks the team, award, attendance and points. Publish, verify the public result and open the appeal period. | Every published team and its logistics record reconcile. If a review changes, use the audited correction process below before handover. |
| 13. Logistics lead completes awards | Leaders submit private ID links for each member and arrival details. Verify documents, passes, accommodation where applicable, and prize receipt. After the event ends, preview and issue participation certificates. | Reconcile winner and participation certificates separately. Registered Round 1 submitters can qualify without physical attendance. A member eligible by both routes receives one participation certificate. |
| 14. SRC closes and archives | Finish appeals, handovers, mentor requests, incidents, meal and kit counts, failed notifications and support cases. Export the necessary reports. Revoke temporary grants and apply the agreed retention policy to private documents. | All campuses signed off. Verify historical result and certificate access after archive in staging before archiving the live edition. Verify the archived winners using the edition slug. |

## Recovery procedures

| Failure | Immediate action and owner | Resume when |
|---|---|---|
| Wrong campus or locked registration | Participant desk checks active registrations, waitlist, pending holds and team membership before changing anything. Preserve any submitted work and escalate roster changes after submission to SRC. | The participant sees the correct team on refresh and the old seat is reconciled. |
| Leader unavailable | Campus head verifies the replacement and escalates for an audited transfer. Preserve drafts, submissions and history. Build this recovery path if the existing team controls cannot perform it. | The new leader can act and the previous leader no longer has leader privileges. |
| Gate loses connectivity | Hold entry. Keep the scanning tab open, switch to backup connectivity and verify each queued scan. The queue is memory-only. If the tab closes, rescan and check existing server records. | A server-confirmed admission or an existing check-in is visible. No duplicate grant or kit is issued. |
| Submission response is lost | Reload server status before retrying. Preserve the draft, original timestamp and error reference. Escalate a missing submission with no draft to SRC for a documented decision. | The hub and staff submission list agree. |
| Judge absent, conflicted or scores diverge | Judging lead replaces unavailable assignments and reruns missing reviews. Allocate a third reviewer when required. Avoid overwriting finished reviews. | No incomplete required sheets or disputed cutoff remains. |
| Valid appeal changes the outcome | Freeze fulfillment, record the appeal and decision, withdraw the affected publication if required, reopen the review in an authorized window, rescore, regenerate the draft and republish. Reconcile points, certificates, logistics and notices with both affected teams. | The public result, team statuses and awards all match. Closing an appeal record alone does not correct scores. |
| Broadcast delivery uncertain | Check audience, history and worker receipts. Retry the same request key after a lost response. Use the hub and venue announcement as fallback for time-critical notices. | Delivery or an alternative acknowledgment is recorded. Queued mail does not prove delivery. |

## Deployment order and staff controls

1. Review existing active editions first. Check each campus for a valid linked team event, matching roster sizes, a registration window, a build window, an RSVP deadline, and a logistics deadline. Correct duplicate historical direct entries before using promotion. The migration preserves existing records. It does not supply event dates or retroactively approve teams.
2. Apply the migrations in timestamp order through `20261230080000_hackathon_configurable_schedule` in a disposable staging database. Use the normal migration owner. The running app needs its existing restricted database role. Deploy the matching API and dashboard together and refresh open staff tabs. Older clients omit the expected phase. If the release fails, keep registration closed and restore a staging snapshot before retrying.
3. Open **Overview** as central SRC. Create a draft, link a published team event for each campus and set the accommodation flag, shortlist capacity and build window. Enter all eight deadlines in IST. The event must cover the build. Activation checks the event, team sizes and date order. Confirm registration state, venue, staffing, capacity and certificate configuration separately on the event screen.
4. Use **Hack day** for each phase transition. Advance registration → presentation submission → evaluation → shortlist → check-in → opening → briefing → build → final submission → demos → judging → completed. Opening evaluation requires at least one presentation and no active late override. Moving to demos requires a final submission. The build defaults to 720 minutes and ends at the earlier of the timer and configured campus end. Final upload is inside this window. Advancing to final submission preserves the deadline.
5. Approve any direct entry before its presentation is submitted. In **Judging**, select the round before assigning reviews. Remove unavailable judges through the roster and fill missing assignments. Recheck coverage after role changes. Record the panel’s reason and exact picks for a shared cutoff rank. A direct entry consumes one shortlist seat. Publish the promoted draft in **Results**, then open the shortlist phase. Use the hub for RSVP. An invitation alone does not admit anyone.
6. In **Teams**, refresh after a deadline. Offer one released place with a new response deadline before the build. The server chooses the next eligible ranked team. Use the tie decision only after the panel resolves an exact tie. Each successful offer consumes its original release. Check-in needs a confirmed team, closed shortlist appeal window and no outstanding live invitations. Unfilled places remain empty if SRC chooses to advance. Keep a signed record of that choice.
7. Schedule confirmed teams in **Teams**. Each demo needs a distinct order and a room with no time conflict. Create meal windows in **Hack day**. Campus reps use **Logistics & Appeals** for checklists, live reports, escalations and closure reports. Review the in-app notification and participant receipt on each rehearsal account. Independently check worker delivery for broadcasts.
8. Publish one first-place winner per campus. Review each member’s private document link in **Logistics & Appeals**. Record a reason when deciding appeals. Correct scores through withdrawal and reopening before fulfillment. Extend the evaluation window first if necessary. After appeals close, issue passes and finalize accommodation. Record the actual handover in **Results**. Handover locks logistics. Complete all campus phases, resolve open review items, and verify certificates before archiving. Check `/tekron/hackathon?edition=<slug>` after archive.

The checklist also includes manual duties. SRC owns judge replacement, exceptional leader recovery, delivery reconciliation, certificate verification, roster revocation and private document retention. Database gates do not certify that the venue or these duties are ready.

## Release rehearsal

Use a disposable migrated database, ordinary role-based accounts, a test mail sink and the actual web client. Record each result with campus, account role, expected state, observed state and issue owner. Never send rehearsal notices to real participants.

- [ ] Apply migrations in order, including the hackathon, PPT certificate, staff reliability and lifecycle migrations. Check migration history first. Exercise database authorization as the runtime role.
- [ ] Run a full successful team through each campus. Include a Pune local winner and an outstation winner. Verify the public result, private logistics and certificate download.
- [ ] Attempt simultaneous cross-campus joins, a pending registration, cancellation and rejoin, leader replacement, incomplete teams and two competing claims for the last place.
- [ ] Test submission immediately before and after cutoff, a revoked link, an extension, a lost response and a phase change during submission.
- [ ] Test both rounds of assignment, a judge conflict, insufficient coverage, a third score, a tie, a reopened review and a stale draft.
- [ ] Test an unqualified registered ticket, a declined team, a wrong-campus ticket, two scanners on one ticket, loss of connectivity, a duplicate meal and a revoked volunteer.
- [ ] Run simultaneous timer changes and confirm every browser sees the same deadline. Check that changing one campus leaves the others untouched.
- [ ] Submit a real test appeal and rehearse a corrected result. Verify prior awards and winner access are reconciled. Retry a broadcast and certificate batch and confirm no duplicate delivery or document.
- [ ] Rehearse at expected peak registration, gate and deadline traffic. Test worker recovery, backup connectivity and the staff handoff. Confirm no unowned exception remains.

**Release decision** · Keep registration closed until setup and registration checks pass and the end-to-end rehearsal proves a team can finish. Hold an affected phase when eligibility, counts, timing or the result is uncertain. Assign the recovery action immediately and let unrelated campuses continue when their dependencies permit.
