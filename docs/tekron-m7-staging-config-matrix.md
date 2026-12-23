# Tekron 3.0 M7 · Staging configuration matrix

## M7 staging handoff · Current configuration contract

The [offline bundle](../infrastructure/tekron-staging/README.md) supersedes the M7.1 standalone dashboard and original Go render for staging. M7.2 and M7.3 verified local candidates only. Earlier missing-input counts refer to the old projections. No hosted secret store has been queried.

| Current staging input | Local evidence and owner action |
|---|---|
| [Public input file](../infrastructure/tekron-staging/inputs.example.yaml) | Four distinct approved image digests, private ingress class, isolated controller and monitoring selectors, TLS reference, issuer, audience and test domains are external. No deployment values have been inferred |
| [Key projections](../infrastructure/tekron-staging/projections.example.yaml) | API needs nine keys and worker two. Worker metrics references the API token explicitly. The migration owner is isolated. Separate TLS, pull-only, browser and mobile contracts must be provided by their owners |
| Shared config | `WEB_APP_URL` and `ALLOWED_ORIGINS` come from the staging allowlist. `OPEN_GOOGLE_SIGNIN=false`, `PAYMENTS_MODE=off`, `EMAIL_MODE=noop` and `DB_QUERY_EXEC_MODE=exec` are rendered. Keep Secrets free of overrides and withhold provider keys |
| Protected offline validation | With the new public shape the empty environment still lacks 21 settings. These are 11 API/worker Secret keys, three dashboard URLs and seven mobile requirements including Android, support and privacy settings. The common web audience is checked. See the exact projection template. Migration, registry, TLS, build revision and base approval are separate gates |
| BusyBox, Node and transport | Linux amd64 BusyBox is digest-pinned by the new renderer. Require owner approval of that pin and the matching Node base. Check the private service origin against authenticated transport policy and dashboard build arguments |
| [Namespace, policy and RBAC](../infrastructure/tekron-staging/prerequisites.yaml) | Observer only by default. No automated deployment identity. Separate authorized operator and admission controls required before granting the unbound coordinator Role. TLS issuance, identity, CNI enforcement and server validation are unverified |

## M7.1 · Dashboard build and runtime handoff

[Build and render wiring](tekron-m7-staging-readiness.md) is present locally. Provisioning remains open. The M7 table below records the original empty-input check. The standalone source manifest remains unchanged.

| Required staging input | M7.1 status and source |
|---|---|
| `NODE_IMAGE`, `GIT_COMMIT` | [Dashboard build](../docker/Dockerfile.dashboard) accepts both. Release engineering supplies an approved digest-pinned Node Alpine base and the reviewed revision. No approved values available |
| `API_INTERNAL_URL` | Build argument now wired. Platform verifies the [renderer](../scripts/render-tekron-staging-dashboard.py) uses the approved staging service and transport. Set the identical build value before Next compiles rewrites |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL` | Required for staging build and runtime. Web approves the single staging origin from the existing preflight allowlist. Never use a production fallback |
| `DASHBOARD_DIGEST`, `BUSYBOX_DIGEST` | Release operator supplies the two verified image digests to the offline renderer. No registry provenance checked. The output is restricted to the staging dashboard Deployment and Service |

## M7 baseline

**Blocked pending owner provisioning.** The [readiness report](tekron-m7-staging-readiness.md) describes the release boundary. A credential-free run of the [offline check](../scripts/tekron_preflight.py#L60) against the rendered staging overlay and both Linux binaries exited 2 with **21 missing inputs**. This matches [M5](tekron-m5.md#staging-inputs-and-promotion-checklist). No hosted settings, Secret contents, registry or provider accounts were queried.

“Missing” means absent from that isolated input set. “Template” means a key exists in the [Go examples](../infrastructure/kubernetes/go/base/secrets.example.yaml), without evidence of a provisioned value. “Rendered” means present in the local YAML only. “Default” means supplied by code when omitted. Literal switch states below are required behavior, never credentials. Angle brackets identify owner-supplied inputs.

## 21 required staging inputs

Use separate API and worker Secret projections, a dedicated migration identity, and public build parameters only for clients. Supply the union to a protected offline validator only. Keep values out of shell history, process arguments, logs, renders, source archives and CI output. A successful union check cannot prove the per-container projections.

| Name | Local status | Required effect or placeholder | Owner and injection point |
|---|---|---|---|
| `DATABASE_URL` | Missing · template | `<app-pool-dsn>` for `nst_app` only | DBA → `nst-api-secrets` |
| `WORKER_DATABASE_URL` | Missing · template | `<worker-pool-dsn>` for `nst_worker` only | DBA → `nst-worker-secrets` |
| `DIRECT_DATABASE_URL` | Missing · template | `<app-direct-dsn>` for `nst_app` LISTEN, SSE and rate-limit updates | DBA → API only |
| `JWT_SECRET` | Missing · template | `<staging-jwt-key>` for access tokens | Security → API only |
| `COOKIE_SECRET` | Missing · template | `<staging-cookie-key>` for cookies | Security → API only |
| `AUTH_EVENTS_IP_PEPPER` | Missing · template | `<telemetry-pepper>` for IP pseudonymization | Security → API only |
| `METRICS_TOKEN` | Missing · template | `<scrape-token>` for protected metrics | SRE → API Secret, worker explicit key reference and restricted collector |
| `WEB_APP_URL` | Missing · API template only | `<staging-web-origin>` for redirects and mail links. Override the worker's non-staging fallback too | Web and platform → both processes |
| `ALLOWED_ORIGINS` | Missing · template | Exact approved staging web origin only | Platform → API |
| `GOOGLE_CLIENT_ID` | Missing · template | `<staging-web-audience>` for OAuth and native ID token verification | Identity → API |
| `GOOGLE_CLIENT_SECRET` | Missing · template | `<staging-oauth-secret>` for code exchange | Identity → API only |
| `GOOGLE_CALLBACK_URL` | Missing · template | `<staging-web-origin>/auth/google/callback` registered exactly | Identity and ingress → API |
| `NEXT_PUBLIC_API_URL` | Missing · Docker build argument | `<staging-api-origin>` for browser API calls | Web → dashboard build and matching runtime |
| `API_INTERNAL_URL` | Missing · build wiring unresolved | `<approved-staging-api-service-origin>` for Next rewrites and server requests | Web and platform → dashboard build **and** runtime |
| `EXPO_PUBLIC_API_URL` | Missing · EAS profiles contain fixed inputs | Same HTTPS API origin as browser | Mobile → isolated staging build |
| `EXPO_PUBLIC_WEB_APP_URL` | Missing · absent in checked EAS build profiles | Same HTTPS web origin for checkout handoff | Mobile → isolated staging build |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Missing · profile key | Exact server web audience | Identity and mobile → native build |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Missing · profile key | `<registered-staging-ios-client>` | Identity and mobile → native build |
| `EXPO_ACCESS_TOKEN` | Missing · template | `<restricted-staging-expo-token>` required even with delivery blocked. No empty-token startup mode | Push owner → worker only |
| `PAYMENTS_MODE` | Missing · default off | Explicitly `off` for both processes. Omit gateway keys | Finance and platform → API and worker |
| `EMAIL_MODE` | Missing · default noop | Explicitly `noop` for both. Suppresses delivery and fails worker mail jobs under production validation | Communications and platform → API and worker |

The four signing, telemetry and metrics secrets must each be distinct, at least 32 characters, non-placeholder and staging-specific. The [API config](../services/backend/internal/config/config.go#L91) and [worker config](../services/backend/internal/config/worker_config.go#L67) enforce different subsets. The [worker manifest](../infrastructure/kubernetes/go/base/go-worker-deployment.yaml#L47) explicitly reads the API metrics key even though the worker example also lists it. Check effective precedence and scope. Never mount the full API Secret into the worker.

The [DSN checks](../scripts/tekron_preflight.py#L39) require password-bearing PostgreSQL URLs with one database name, the same pooled host and port for both roles and a distinct direct endpoint. Use transaction pooling and validated TLS on both legs. The validator accepts `require`, `verify-ca` and `verify-full`. Prefer verified hostname and CA trust, provision any `sslrootcert` file separately and prove certificate validation. Only `public` is accepted as an explicit schema. No loopback, privileged runtime login, cross-environment endpoint or shared app/worker user. Verify actual roles, grants and pool routing after restore.

## Rendered settings and runtime defaults

Source of rendered settings is [nst-go-config](../infrastructure/kubernetes/go/base/configmap.yaml) in the [staging overlay](../infrastructure/kubernetes/go/overlays/staging/kustomization.yaml). Review each Secret for overrides. The validator rejects conflicting ConfigMap values. Code defaults do not constitute staging approval.

| Settings | Local status and purpose | Provisioning or acceptance owner |
|---|---|---|
| `NODE_ENV` | Rendered `production` for strict validation on **staging infrastructure** | Platform retains this mode |
| `PORT`, `WORKER_PORT` | Rendered. API 3001 behind service 80, worker 3002 behind 3002. Named HTTP ports and probes must match | Platform verifies services, readiness and liveness |
| `RATE_LIMIT_REPLICAS`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_USER_MAX`, `RATE_LIMIT_UNAUTH_MAX` | Rendered. Six API replicas and a matching divisor. Limits are per-process inputs | SRE validates totals, rollout surge and load budget. One worker replica in render |
| `PGX_EXEC_MODE`, `DB_QUERY_EXEC_MODE`, `DB_MAX_CONNS` | First rendered but not read by these entrypoints. API reads the second, defaults to exec and 20 pooled connections. Worker fixes exec and 10 | DBA checks [API](../services/backend/cmd/api/main.go#L87) and [worker](../services/backend/cmd/worker/main.go#L42). Budget 130 nominal client slots plus direct listeners, surge, migration and operations. Size actual server pools separately |
| `ALLOW_INSECURE_COOKIES_LOCAL_DEV`, `ENABLE_STORE_REVIEWER_LOGIN`, `JWT_ALLOW_LEGACY_ISSUERLESS`, `ATTENDANCE_OFFLINE_SYNC_ENABLED` | Rendered false. Required false by preflight | Security retains all four. Omit `JWT_LEGACY_ISSUERLESS_UNTIL` |
| `JWT_ISSUER`, `JWT_AUDIENCE` | Rendered shared defaults. No staging override demonstrated | Identity verifies isolation and client compatibility with separate staging keys |
| `ALLOWED_EMAIL_DOMAINS`, `OPEN_GOOGLE_SIGNIN` | Domain list rendered. Open sign-in defaults true and bypasses the domain check | Identity restricts the test roster, explicitly closes open sign-in, checks authorized student fixtures and limits ingress independently. See [auth](../services/backend/internal/auth/service.go#L124) |
| `CAMPUS_CIDR_BLOCKS`, `CAMPUS_EGRESS_CIDRS` | API example only for first, second is a fallback. Optional campus classification | Network owner supplies only approved synthetic test ranges or omits both |
| `MIN_APP_VERSION`, `TEKRON_MODE_DEFAULT` | Minimum rendered. Mode defaults true for client visibility | Mobile checks compatible builds. Neither closes registration |
| `TOTP_WINDOW_SECONDS` | Rendered QR timing | Check-in lead and SRE verify clock synchronization |
| `SSE_HEARTBEAT_INTERVAL_MS`, `SSE_MAX_PENDING_EVENTS`, `SSE_MAX_CONNECTIONS`, `SSE_REVALIDATION_INTERVAL_MS`, `SSE_RECONNECT_MAX_BACKOFF_MS`, `SSE_MAX_CONNECTIONS_PER_USER` | First five rendered, per-user cap defaults in code | SRE confirms heartbeat, bounded queues, authorization rechecks, listener reconnect and proxy timeouts |
| `WORKER_CONCURRENCY`, `WORKER_BATCH_SIZE`, `WORKER_POLL_INTERVAL_MS`, `WORKER_MAX_RETRIES`, `WORKER_SHUTDOWN_TIMEOUT_MS` | Rendered. Shutdown budget 25 seconds inside 35 seconds pod grace | Worker owner verifies drain, queue age, retries and five-minute lease expiry |
| `EXPO_API_BASE_URL`, `EXPO_REQUEST_TIMEOUT_MS`, `EXPO_RECEIPT_DELAY_MINUTES`, `EXPO_MAX_BATCH_SIZE` | Rendered with external provider destination. No push-off switch in loader | Push and network owners require enforced outbound deny and no device destinations. Review an isolated sink separately |
| `AUTH_EVENTS_RETENTION_DAYS`, `AUTH_EVENTS_RETENTION_INTERVAL_MS`, `NOTIFICATION_JOBS_RETENTION_DAYS`, `NOTIFICATION_JOBS_RETENTION_INTERVAL_MS`, `NOTIFICATION_JOBS_PURGE_BATCH_SIZE` | Defaults only. Worker cleanup runs automatically | Data owner approves retention, disposable queues and evidence windows before worker start |

## Build, infrastructure and recovery inputs

| Inputs or resources | Local status, purpose and required boundary | Owner |
|---|---|---|
| `RELEASE_SHA`, `GIT_COMMIT`, workflow `target_sha`, image digests, `ghcr-pull-secret` | Missing reviewed release identity and pull evidence. Same full lowercase revision for API, worker, migrator and dashboard. Record per-image digests, SBOM and provenance separately | Release engineering and registry owner |
| Staging namespace, scoped runner, service account, Lease, Job, logs, Deployment and NetworkPolicy RBAC | Go resources render under `nst-events-staging`. [Migration RBAC](../infrastructure/kubernetes/github-actions-migration-rbac.yaml) and [policy RBAC](../infrastructure/kubernetes/github-actions-networkpolicy-rbac.yaml) target another namespace. Staging grants unverified | Platform supplies dedicated context and least privilege. No generic Secret reads |
| Migration-only `DATABASE_URL` in `nst-db-admin-secrets` | Template only. Direct TLS migration owner with DDL rights, full visibility and TEMP for 205. Distinct from API's same-named key. [Job helper](../scripts/deploy-migration.sh#L444) has admin and local URL fallbacks. Require explicit validated target | DBA and release operator |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `PGDATA`, role bootstrap, extension support, volumes | Standalone [Postgres manifest](../infrastructure/kubernetes/postgres-statefulset.yaml) outside overlay. Raw bootstrap credentials stay out of application pods. Confirm isolated database name, PostGIS, owner privileges and persistent storage | DBA supplies isolated service or managed equivalents |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `POOL_MODE`, `AUTH_TYPE`, `SERVER_RESET_QUERY`, `MAX_CLIENT_CONN`, `DEFAULT_POOL_SIZE`, `RESERVE_POOL_SIZE`, `nst-pgbouncer-secrets` | [Pooler manifest](../infrastructure/kubernetes/pgbouncer-deployment.yaml) outside overlay. Role mappings, TLS trust, pool sizes and reset behavior unverified | DBA provisions separate role authentication and verifies session isolation |
| Staging host, DNS, TLS termination and certificates, trusted CA, ingress class, restricted routes, egress policy | One host rendered. [Preflight allowlist](../scripts/tekron_preflight.py#L16) has one staging origin. Certificate and external controls unverified. Base policies allow outbound TCP 443 without a destination restriction | Network and security owners. Restrict actual effective policy before any pod starts |
| Dashboard service, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, `INTERNAL_API_URL`, `INTERNAL_SERVICE_URL`, `HOSTNAME` and dashboard `PORT` | Separate [dashboard manifest](../infrastructure/kubernetes/dashboard-deployment.yaml) uses a different namespace and legacy internal key. [Next config](../apps/dashboard/next.config.ts#L3) reads `API_INTERNAL_URL` at build. Use staging canonical origin, disable indexing and verification, omit conflicting aliases, validate bind and probe settings | Web and platform approve staging-only build wiring before image acceptance |
| `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`, native app IDs, signing fingerprints, URL schemes, EAS project and update channel | [Profiles](../apps/mobile/eas.json) contain fixed values, no staging acceptance. No implicit approval of preview | Mobile and identity register isolated clients, validate deep links, signing and OTA separation |
| `EXPO_PUBLIC_PROD_API_URL`, `EXPO_PUBLIC_SUPPORT_EMAIL`, `EXPO_PUBLIC_PRIVACY_POLICY_URL` | [Mobile fallbacks](../apps/mobile/src/infrastructure/config.ts) can use non-staging destinations. Require explicit approved public inputs and inspect the built bundle | Mobile and privacy owners. Exclude `EXPO_PUBLIC_DEV_AUTH_TOKEN`, `EXPO_PUBLIC_DEV_USER_ID` and publication tokens |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, legacy `PAYMENT_WEBHOOK_SECRET` | Withhold while off. Only after separate sandbox approval use matching test account, signed callbacks and no conflicting alias. Never live | Finance and gateway owner |
| `MAILER_MODE`, `AWS_REGION`, `AWS_SES_FROM_EMAIL`, SES workload identity | Omit alias or match `EMAIL_MODE`. No SES credentials, sender or egress initially. Later sandbox requires verified sender and recipient controls | Communications and IAM. [Production worker behavior](../services/backend/internal/worker/tekron_jobs.go#L33) |
| `PGHOST`, `PGPASSWORD`, `BACKUP_DIR`, `RETENTION_DAYS`, `DUMP_ATTEMPTS`, `REQUIRE_OFFSITE_BACKUP`, `BACKUP_PUBLIC_CERT`, key escrow | [Backup job](../infrastructure/kubernetes/backup-cronjob.yaml) outside overlay. Require isolated storage, verified encryption and independently held restore key. Legacy `BACKUP_ENCRYPTION_PASSPHRASE` alone is insufficient | DBA and recovery owner |
| `STORAGE_PROVIDER`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` or `S3_ENDPOINT`, `S3_BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` / `AWS_DEFAULT_REGION` | Conditional backup destination only. No staging store verified. Scope access and retention to disposable recovery data. Do not share SES or production identity | Storage and security owners |
| Metrics scraper, staging logs, alert receiver, paging route, restore and load budgets | [Rules](../infrastructure/monitoring/prometheus-rules.yaml) and [routing](../infrastructure/monitoring/alertmanager-config.yaml) exist. No isolated receivers or end-to-end evidence | SRE supplies monitored test destinations and approved thresholds |

## Conditional rehearsal settings

These are operator inputs outside the 21-key preflight. None were supplied or used for hosted testing.

| Names | Purpose and remaining owner action |
|---|---|
| `TARGET_DB_HOST`, `TARGET_DB_PORT`, `ARTIFACT_NAME`, `VERIFY_DIR` | Recovery operator selects a proven isolated restore destination, independently verified sanitized artifact and private evidence directory. Confirm destination identity before any restore |
| `BASE_URL`, `LOADTEST_USERS_FILE`, `LOADTEST_USER_COUNT`, `NEW_PRIVATE_RESULTS`, `PRIVATE_DIR` | SRE supplies the verified private tunnel, scoped synthetic roster, approved count and private results directories for the [M5 load protocol](tekron-m5-load.md#staging-protocol). Never use live sessions |
| `PROFILE`, `RAMP_UP`, `HOLD`, `RAMP_DOWN`, `SSE_HOLD_SECONDS`, `BROWSING_VUS`, `REG_VUS`, `ATT_VUS`, `SSE_VUS`, `MIXED_BROWSING_VUS`, `MIXED_REG_VUS`, `MIXED_ATT_VUS`, `MIXED_SSE_VUS` | SRE approves duration and per-scenario concurrency from demand forecasts. Keep usage reporting disabled. Count successful business outcomes separately from expected conflicts. The generic runner does not cover all Tekron flows |
| `EXPO_TOKEN`, `GOOGLE_SERVICE_ACCOUNT_KEY_PATH`, `GITHUB_TOKEN`, runner credentials | Withhold publishing and submission access. A later authorized pipeline requires separate protected identities. None belong in app settings or the archive |

Do not project `ADMIN_DATABASE_URL`, `TEKRON_QA_DIR`, developer dotenv files, CI credentials, production secret sets or privileged backup settings into runtime services. Build clients from explicitly reviewed public fields only. The generic [operations guide](../OPERATIONS.md) and [recovery guide](disaster-recovery/DATABASE_BACKUP_AND_RESTORE.md) describe additional environments. Their namespace, runner, storage and provider examples are not staging configuration.
