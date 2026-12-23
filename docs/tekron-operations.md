# Tekron 3.0 rehearsal and operations

See the [M5 release checklist](tekron-m5.md) and [staging load plan](tekron-m5-load.md) for the current decision and evidence.

Applies to the January 3, 2027 launch target and the January 29–31 fest. The environment below is a local rehearsal. Staging, recovery and payment activation still require evidence from the infrastructure owner.

## Isolated QA while registrations are live

Use a trusted checkout on a private development machine or a protected, single-use CI runner with a local Docker socket. Restrict runner access to named QA operators, require reviewed code and retain the run log with the commit, image digest and CI actor. The app has no QA route or role switch. A staff account alone confers no runner access. Do not make this a public CI job, share Docker access with the app or run it on the production host.

From the repository root on tekron, prepare the CI image if missing, then choose one run.

```sh
docker build --platform linux/amd64 -f docker/ci/Dockerfile.postgres -t nst-events-ci-postgres:local .
scripts/tekron-qa.sh --isolated
scripts/tekron-qa.sh --isolated --stress
scripts/tekron-qa.sh --isolated --profiles
scripts/tekron-qa.sh --isolated --full
scripts/tekron-qa.sh --isolated --interactive
```

* Without explicit opt-in the script exits. It creates a labeled, disposable cluster using tmpfs, an ephemeral loopback port and independently generated credentials. It neither accepts a database URL argument nor selects records from an existing database. Its exit trap stops only the container it started. Check for a surviving labeled run after host or daemon failure and have the runner owner dispose of that exact instance.
* Migrations and synthetic fixtures use a private direct connection. Handler and job transactions use the real restricted roles. The test binaries call local handlers with fixtures and inject fake providers. No shared capacity, queue, payment, QR, email, results, report, analytics or conversion path exists. Do not copy rows between databases. Use a runner without production secrets, database routes or provider egress. The script itself is not a network sandbox.
* The run ID, OS actor, timestamps, test names and outcomes identify the rehearsal. Store the log outside the disposable database. A shared OS account cannot attribute individual operators. The stress switch runs seven suites three additional times. The full switch runs all untagged Go packages serially with the race detector. The script fails for top-level skips and test failures.
* Both scripted and interactive local QA can run during open registration. For a hosted rehearsal, provision a separate API, worker, dashboard, identity client, key store, domain, cookies, metrics, queue, object storage and database. Gate the origin with institutional SSO and an audited QA allowlist. Restrict outbound traffic to a mail sink and approved sandbox hosts, deny production database and provider access, and deny public indexing. Rehearse the same migrations and application authorization. No such hosted tenant was deployed. A shared database with a test payment switch is unsuitable.

### Run the interactive rehearsal

Wait for the private launcher file printed by the script to appear. Open it once in an isolated browser profile on the same machine. Never share the file. Alternatively, with the pinned Playwright dependency and matching Chromium installed, run the following from a second terminal. Set `launcher` to the printed path.

```sh
node tests/e2e/tekron-rehearsal.cjs "$launcher"
```

The Go test binary with the `tekronqa` build tag serves a separate console on loopback. The launcher exchanges a single-use value for a short-lived HttpOnly cookie. Database connections must point to the same local, randomly named test database with the expected user for each connection. An ordinary browser, a copied launcher after first use or a production staff role cannot start the rehearsal. The console uses synthetic participants A and B and a fixture staff member. The local operator controls all three. Keep the machine private. Application handlers still check signed identities and use the restricted runtime roles. Simulated captures require an owned fake test payment. Worker delivery goes to a local mail sink.

1. Complete both profiles, have A take the last solo seat, create a team, then use B to waitlist and join that team.
2. Cancel A's solo registration. Run the worker and check promotion and reminder categories. Switch to B, select the promoted booking and check it in.
3. Publish the winner, process mail, check the certificate and withdraw the result. Reserve a paid seat, simulate capture, cancel and run the refund worker.
4. Choose **End and discard**. Confirm the terminal records closure and container removal. The session also expires after 30 minutes. The automated rehearsal ends the session on completion. An interrupted run requires checking the labeled container and private launch directory.

The console drives real API and database operations with synthetic authentication. It does not exercise institutional login or the normal Next.js interface. Test the standard dashboard separately with `pnpm exec playwright test --config tests/e2e/tekron.config.ts`. Its discovery fixture exercises the browser UI and camera policy.

### Notification rollout

Apply migrations through `20261224003300_tekron_profile_organisation` before the updated application and worker. Coordinate the worker switch so old consumers cannot claim new categories. Issuance, publication, venue-only changes and cancellations enqueue work in the originating transaction. The worker scans at most 200 new clock notices per pass. A confirmed attendee without check-in is eligible from 60 minutes before start until five minutes before start, then from start until the earlier of event end or ten minutes after start. Database time governs eligibility. Confirm these defaults with fest operations. Monitor oldest due work and expiry of that window. A backlog can suppress an overdue reminder.

Use an isolated mail sink to confirm category, recipient, IST date and link origin. Compare delivery leases, job attempts and provider receipts after a restart. The sender rechecks current state and suppresses stale work. An external acceptance followed by a crash before recording success still needs operator reconciliation. Never replay an uncertain delivery in bulk. Cancellation messages alone do not change the status of a paid registration or settle a refund.

### Uncertain submissions

Drain or stop every older worker before the switch. Older workers may replay ambiguous jobs. Keep the webhook receiver available. Use the [read-only report](tekron-payment-reconciliation.sql) from an approved reporting account with a statement timeout. Never include email addresses, provider payloads or credentials in an incident ticket.

* Finance matches each order reservation by receipt, account, amount and environment. A missing local order does not prove rejection. Preserve the reservation and audit trail.
* A refund dispatch records `SUBMISSION_UNCERTAIN` before calling the provider. A crash before the request can therefore require manual review too. A returned receipt still awaits settlement. Match the stored payment, full amount and refund ID against the provider. A matching processed webhook can settle the refund. Escalate conflicts, failures and missing callbacks to finance and the gateway owner. Do not clear the marker or submit again as an automatic repair.
* Communications reviews `UNCERTAIN` and overdue `SENDING` deliveries individually. Correlate the delivery ID, event, provider logs, receipt and time in the approved console. A missing provider ID can leave the outcome unresolved. Freeze replay until communications approves a disposition. Recheck current eligibility before an authorized replacement. Keep the original record and the approval. No bulk replay.
* A delayed reminder or start notice that misses its window is consumed without sending. Monitor queue age during rollout. Fest operations owns the decision on any catch-up communications.

## Configuration reference

Names and example placeholders only. Local means a developer service. Tests use synthetic fixtures or the isolated runner. Staging means independent infrastructure with production-like validation. Keep production secrets in the deployment secret store. Never put signing material in a public client variable.

| Name | Purpose | Requirement and environment | Example placeholder |
|---|---|---|---|
| NODE_ENV | Runtime validation | Set explicitly on API and worker. Use production for staging and production, test for isolated processes | production |
| DATABASE_URL | API runtime pool | Required for API, nst_app only. Runner supplies tests | <app-dsn> |
| WORKER_DATABASE_URL | Job pool | Required for worker, nst_worker only | <worker-dsn> |
| DIRECT_DATABASE_URL | Direct application listener connection | Use nst_app on the direct listener endpoint outside transaction pooling. The disposable local runner also uses a privileged direct fixture connection | <direct-dsn> |
| ADMIN_DATABASE_URL | Privileged test setup | Isolated fixtures only. Omit from deployed services | <isolated-admin-dsn> |
| JWT_SECRET, COOKIE_SECRET | Independent signing material | Each required by API, at least 32 characters, different per environment | <separate-secret-references> |
| AUTH_EVENTS_IP_PEPPER | Auth telemetry | Required for production validation | <telemetry-secret> |
| METRICS_TOKEN | Protect metrics | Required on production API and worker, provision scoped collector access | <scrape-secret> |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | Google OAuth client | API requires both. Separate staging and production clients | <oauth-client>, <oauth-secret> |
| GOOGLE_CALLBACK_URL | Exact registered redirect | Required by API, HTTPS outside local | https://api.example.invalid/auth/google/callback |
| WEB_APP_URL, ALLOWED_ORIGINS | Redirect destination and browser origin list. The worker requires WEB_APP_URL for production SES | Explicit HTTPS origins without paths for staging and production. Local loopback only in development | https://fest.example.invalid |
| OPEN_GOOGLE_SIGNIN | Verified external participant sign-in | Optional, set explicitly for launch | true |
| ALLOW_INSECURE_COOKIES_LOCAL_DEV, JWT_ALLOW_LEGACY_ISSUERLESS | Development and legacy options | Optional, keep both disabled outside local | false |
| PORT, WORKER_PORT | HTTP listeners | Optional, match probes | 3001, 3002 |
| DB_MAX_CONNS, RATE_LIMIT_REPLICAS | Pool budget and rate limits | Optional, size for replica count and database budget | <pool-budget>, <replicas> |
| PAYMENTS_MODE | Gateway selection in API and worker | Defaults off. Test only on isolated data. Live only on approved production deployment | off |
| RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET | Gateway pair | Required for interactive sandbox and live, separate per environment. No keys for local fake unit tests | <key-id>, <gateway-secret> |
| RAZORPAY_WEBHOOK_SECRET | Verify raw gateway payload | Required for signed gateway webhooks. PAYMENT_WEBHOOK_SECRET is a legacy fallback | <webhook-secret> |
| EMAIL_MODE | Worker delivery, MAILER_MODE fallback | Use fake delivery only for tests. Production requires ses for working mail | ses |
| AWS_REGION, AWS_SES_FROM_EMAIL | SES region and verified identity | Required deployment choices for SES. Use scoped workload identity through default SDK credentials | <region>, <verified-sender> |
| EXPO_ACCESS_TOKEN | Expo provider | Worker process requires it, injected worker unit tests do not | <expo-secret> |
| TEKRON_MODE_DEFAULT | Server app configuration | Optional mobile visibility setting, never a QA switch | true |
| NEXT_PUBLIC_API_URL, API_INTERNAL_URL | Browser and server-side API origins | Set for dashboard builds and deployment, route only to matching environment | https://api.example.invalid |
| EXPO_PUBLIC_WEB_APP_URL | Mobile checkout link to /tekron/me | Use the matching HTTPS site origin. If absent, participants see instructions to sign in manually | https://fest.example.invalid |
| EXPO_PUBLIC_API_URL | Mobile API endpoint | Set per build profile | https://api.example.invalid |

For staging, set EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID to the server OAuth audience and EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID to the registered iOS client. Verify Android application signing and registration separately. Follow the [offline rendering and validation procedure](tekron-m5.md#staging-inputs-and-promotion-checklist) with the actual reviewed release identity. A raw Kustomize overlay contains unresolved tag markers.

## Deployment and monitoring checklist

1. Record the reviewed revision, immutable image digests and migration list. Build API and worker from the pinned Go builders and nonroot distroless stages, then dashboard and migration images. Replace manifest image placeholders. Docker Compose persists a local database, so use the disposable runner for destructive fixture setup. Render staging overlays and verify ingress, TLS, service accounts, secret references, resource limits and pool sizing.
2. On a clone, take a recoverable snapshot before applying the pending Prisma migrations once with an authorized migration role. Check function ownership, EXECUTE grants and role attributes. Compare a normalized schema to the migration authority and resolve any pre-existing drift. The local runner executes SQL files directly and does not populate Prisma migration history.
3. Check API and worker startup, /ready and /health through their services. Scrape authenticated /metrics. Test graceful termination with work in flight. Carry the request ID through support records, then correlate internal payment, receipt or job IDs in restricted audit tools. Keep email, phone, checkout payloads, ticket material, cookies and provider bodies out of logs and metrics. Review error columns before sharing diagnostics.
4. Run [read-only reconciliation](tekron-payment-reconciliation.sql) with an authorized reporting identity and statement timeout. Restricted application visibility can undercount. For each stale reservation match receipt, environment and amount against the provider. Freeze new attempts until the provider confirms the outcome. Have finance and an authorized operator reconcile any capture or refund against registration, gateway and audit records. Do not delete a reservation or resend a charge on timeout. Investigate unresolved partial refunds separately.
5. Existing Prometheus rules cover API errors and replicas, worker availability, queue/dead letters, Expo and database health. Confirm paging deliveries. Suggested starting alerts are any mismatch, counter drift, repeated paid order, overdue receipt over two minutes, failed refund, stale five-minute job, two-minute send lease or missing critical escalation. Page on sustained database pool timeouts, queue age over two minutes, scanner errors or API 5xx above 1% for five minutes. Review pending refunds older than an hour with finance. Tune using staging measurements. Add the Tekron-specific queries to a restricted collector and verify alerts before launch.
6. Exercise two replicas against the intended pooler and database tier. Run the isolated workload, increase bounded synthetic demand to expected peak plus headroom, measure p50/p95/p99, pool wait, job age, contention and error rates. Pause the test worker, restart it and inspect stale recovery. Simulate sandbox latency and provider unavailability. Verify attendance counts and ledger totals after every run. Stop on any capacity drift, duplicate financial effect or unexpected provider traffic.
7. Roll back by pausing new paid registrations and draining in-flight work, retaining webhook intake and reconciliation records. Deploy a verified compatible API/worker/dashboard set. Leave additive tables and receipts in place. Rehearse column-level grants and old binaries on the clone. Use a reviewed forward fix for incompatible policies. Restore to a separate database for disaster recovery and reconcile payments after the restore point before switching writes.
8. The repository backup CronJob schedules a logical dump every six hours. Verify storage, encryption, retention and independent restoration. Obtain the RDS instance identifier, recoverable window, approved RPO and RTO, network placement and KMS access. Restore into isolation, verify PostGIS, policies, runtime roles, registration totals, financial references, points and job state. Keep external delivery disabled and record recovery times. A logical dump alone cannot establish PITR.
