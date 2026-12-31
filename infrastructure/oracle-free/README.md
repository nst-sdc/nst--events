# NST Events private deployment rehearsal

The default deployment listens only on localhost. It does not create a cloud account, change DNS or import records. Keep the existing site in service until a rehearsal passes and the data owner approves cutover. A single machine has no automatic failover.

## Operator setup

1. In the home region of an unupgraded Oracle Free Tier tenancy, check available capacity and remaining allowances. Plan one Always Free Linux ARM64 A1 VM with 2 OCPUs, 12 GB RAM and a 100 GB boot disk. Count other instances and volumes first. Stop if anything requires payment. Restrict SSH to the operator. Keep the app ports closed.
2. Install Docker Engine with Compose v2 or later, Bash, OpenSSL, age, flock and rclone. Use a reviewed checkout at /opt/nst-events. Run the commands below from infrastructure/oracle-free as the VM operator with Docker access. The private settings directory defaults to /etc/nst-free and must be writable by that operator.
3. Run `./nst init` once. Keep runtime.env outside the checkout and save an encrypted copy separately. Supply the Google OAuth client ID and secret, Expo access token, allowed domains for **all four campuses**, and verified campus CIDRs through the private file. The Google web callback is `https://events.nstsdc.org/auth/google/callback`. Use isolated test credentials and synthetic records during rehearsal. The profile disables email and payments. Do not use it to replace a site relying on delivery or payment jobs until those integrations have been reconciled.
4. Run `./nst check`, then `./nst start` for an empty rehearsal database. This builds the ARM services, initializes roles, runs Prisma migrations and checks the worker, API and Tekron page. For repeat deployments first verify a current backup and schedule a maintenance window. The migration and role changes are real writes. Keep the same private settings when restarting.
5. Use `./nst status` for readiness. Forward port 8080 for the app and 3100 for Grafana over SSH. Verify both Prometheus targets with the Grafana query `up{job="nst"}`. Check anonymous public responses for cache hits and team responses for isolation. Rehearse login on an authorized HTTPS staging name using its own OAuth callback.

## Recovery

Create an age key pair on a separate trusted machine. Keep the private identity off the server. Put only the public recipient in /etc/nst-free/recipient. Configure a restricted rclone S3-compatible remote called oracle in /etc/nst-free/rclone.conf for a private dedicated unversioned bucket called nst-events-backups. Restrict access to the bucket and disable public reads. Verify at least 12 GB of free object storage headroom plus room for in-flight uploads and check the request allowance before scheduling. The script limits each encrypted dump to 1 GB and rotates twelve two-hour slots. It does not account for other tenancy usage.

Run `./nst backup` and check the exit status. Schedule the following in the operator's crontab only after verification. Monitor failures and the last-backup timestamp. A failed upload requires investigation.

```cron
15 */2 * * * /opt/nst-events/infrastructure/oracle-free/nst backup
```

Download a verified slot to a trusted recovery host, decrypt using `age -d -i IDENTITY -o recovery.dump slot-N.dump.age`, and restore into an empty isolated PostgreSQL 16 database with PostGIS packages and both runtime roles available. Use `pg_restore --exit-on-error --single-transaction --no-owner -d nst_events recovery.dump` as the recovery owner. Verify roles, row policies, migration history, registration counts, submissions, receipts and team links before starting workers. Never test a restore against the live database. Two-hour backups alone can lose submissions between snapshots. Take extra verified copies around deadlines and keep an independent final archive.

## Rehearsal and switch

Use the seed instructions in tests/load/README.md only on a disposable instance. Create the active synthetic hackathon and link separate published team events for Delhi NCR, Pune, Bangalore and Hyderabad. Register distinct test participants in teams on all four campuses. The generic load seed alone does not enroll them. From another machine forward the private gateway to 127.0.0.1:8080. From the repository root run the smoke profile first.

```sh
export BASE_URL=http://127.0.0.1:8080 ISOLATED_STAGING=true
export LOADTEST_USERS_FILE="$PWD/tests/load/.generated/users.json"
k6 run tests/load/scenarios/07-hackathon.js
PROFILE=peak ALLOW_HACKATHON_PEAK=true k6 run tests/load/scenarios/07-hackathon.js
```

The peak profile requires 3,750 distinct synthetic users. It checks hub and brief reads at 3,000 concurrent participants with a 3,750 burst. Also run registration, attendance and SSE scenarios separately and rehearse simultaneous pitch and final submissions with receipt reconciliation. Check rate limits from shared campus networks, disk usage and worker lag. A passing read rehearsal alone does not certify capacity.

Keep test data separate from the restored production copy. Coordinate a write freeze with NST, stop the old workers, export the final database and any external assets, restore on the new isolated instance, and reconcile counts and role permissions. Confirm mobile API routing and sign-in. After approval and a fresh verified backup, choose **one** ingress. For direct HTTPS use `./nst publish public`, allow TCP 80 and 443, and point only the authorized events subdomain to the VM. For an NST-managed Cloudflare tunnel, put its token in /etc/nst-free/tunnel-token and route to http://gateway:8080 via `./nst publish cloudflare`. Keep database, monitoring and gateway ports private. Check HTTPS, registration, submission receipts and organizer access before reopening writes. If validation fails switch back while writes remain paused. After writes resume, reconcile any new data before rollback.
