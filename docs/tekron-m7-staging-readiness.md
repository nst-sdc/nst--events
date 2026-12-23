# Tekron 3.0 M7 · Staging release readiness

## M7 staging handoff · 21 December 2026

**HOLD.** This section supersedes the infrastructure and workflow gaps below. The four historical M7.2–M7.3 local candidates recorded below were reused without rebuilding, starting containers, connecting to databases, applying migrations, invoking providers or publishing images. Those local candidates used an earlier 626-file context and do not cover the current 206-migration tree. The regenerated current build context contains 628 files, including all 206 migrations: `context.jsonl` SHA-256 `3948e442b8f29da2ca75a01e128c522e2ebbdbd663bfa7807f42aa631a473022` and context tar SHA-256 `ed705fa434752eca6be32f2c283d93470210327e60a874bdec81c2ac3d5bf3dc`. Rebuild and verify images from that context before approval. The source revision still requires approval.

### Local supply chain evidence

**Final offline evidence check — HOLD.** All six entries in [SHA256SUMS](tekron-m7-evidence/SHA256SUMS) matched the files on disk. For API, worker, migrator and dashboard, CRITICAL, HIGH, MEDIUM and LOW counts remain unknown. Scanner and cached database availability were not assessed. No scan reports, affected-package determinations or fix versions were produced. The checksum check establishes file integrity only.

| Local candidate | SPDX 2.2 package records | Verified OCI layers |
|---|---:|---:|
| [API](tekron-m7-evidence/api.spdx.json) | 45 | 15 |
| [Worker](tekron-m7-evidence/worker.spdx.json) | 60 | 15 |
| [Migration](tekron-m7-evidence/migrate.spdx.json) | 264 | 11 |
| [Dashboard](tekron-m7-evidence/dashboard.spdx.json) | 239 | 8 |

- [Verification record](tekron-m7-evidence/verified-images.json) and [checksums](tekron-m7-evidence/SHA256SUMS) bind the historical local IDs, platform manifests, config digests, attestation descriptors, base pins and the earlier M7.2 tar hash. Recomputed SHA-256 and size for all referenced image and attestation blobs from local OCI exports. Each index matched the previously recorded ID. Each attestation descriptor referenced the matching Linux amd64 image. BuildKit's SLSA v0.2 predicates contained the expected pinned base and exact historical M7.2 context digest. Revision labels remain local-only. Those image records do not cover the regenerated 628-file, 206-migration context above.
- The statements have empty subject arrays and no verified release signature. These checks establish local content consistency only. They cannot establish builder identity, source approval or registry provenance. Require separately signed subject-bound attestations and verified registry digests for the actual approved builds.
- Docker SBOM 0.6.0 with Syft 0.43.0 catalogued the local IDs. Counts are package records, not unique components across images. The distroless parser warned on dpkg metadata lines. An independent comparison matched all five package/version records from the status fragments for each Go image. Inventory completeness remains unproven. **No vulnerability scans were performed.** Require independent security assessment and signed disposition against the exact candidate digests. No clearance or certification is asserted.
- Resolved official BusyBox 1.36 anonymously. The index SHA-256 was `73aaf090f3d85aa34ee199857f03fa3a95c8ede2ffd4cc2cdb5b94e566b11662`. Re-read the Linux amd64 child by digest and verified SHA-256 `b7f3d86d6e84fc17718c48bcde1450807faa2d56704205c697b4bd5df7b9e29f`. This is the renderer's candidate pin. Binary execution, signature verification and approval remain outstanding.

### Offline staging package

Use the [operator instructions](../infrastructure/tekron-staging/README.md), [matrix](tekron-m7-staging-config-matrix.md) and [renderer](../scripts/tekron_staging.py) for this stage. Do **not** layer the original Go network policies over this output. The staging renderer reads the existing workload definitions and constructs a separate bundle. Historical M7 references to rendering the generic overlay are for comparison only.

- Rendered 23 resources using synthetic digest and owner inputs. Namespace `nst-events-staging` has restricted pod admission. All three Deployments are paused. The migration Job is suspended with no automatic retries. Separate ClusterIP services, API disruption budget, nonroot workloads, restricted observer, unbound release-specific migration coordinator Role and one-time Lease are included. No Secret values are emitted. There is no automated activation or implicit migration permission.
- Seven network policies provide default deny and scoped application, database, DNS, monitoring and private ingress paths. Ingress exposes only exact `/ready` and `/api/health` paths with a TLS Secret reference. Public registration and OAuth paths remain closed. Payment mode is off, email mode is noop and provider egress has no exterior allow. Production-mode mail attempts still fail. A paused Deployment does not drain running replicas. Existing cluster grants, routing and CNI enforcement need separate proof.
- The [validation workflow](../.github/workflows/tekron-staging-validation.yml) is manual, restricted to the `tekron` branch, uses read-only repository access and an ephemeral hosted runner, and has a distinct name from the existing CI trigger. It checks the frozen allowlist and hashes, builds synthetic candidates into local Docker only and copies unstarted Go binaries for validation. No deployment, registry login, artifact upload, production promotion, mobile publishing or cluster context is configured. Existing main workflows remain unchanged. Validate availability of manual dispatch in repository settings without changing main.
- [Seven targeted tests](../scripts/ci/tekron_staging_test.py) passed using the actual M7.3 Go binaries and in-memory synthetic settings. Checks covered configuration, missing and rejected inputs, workload holds, image references, service routing, policy structure, TLS references, RBAC and workflow boundaries. Actionlint passed. The empty protected-input check rejected 21 missing settings with no YAML output. A scratch counter initially expected 22 resources and was corrected to include the unbound coordinator Role. No hosted workflow, Kubernetes admission, recovery, provider or load test ran.

### Remaining external gates, in order

1. **Release engineering and security** must review the complete worktree and evidence checksums, reconcile the frozen path list with the intended revision, provide independent assessment and approve source, dependencies, base images and BusyBox. Supply authorized staging-only build provenance, verified image digests, signatures and an actual supported rollback pair. Local hashes are not deployable approvals.
2. **Platform, DBA and identity** must provide the [private deployment inputs](../infrastructure/tekron-staging/inputs.example.yaml), [isolated key projections](../infrastructure/tekron-staging/projections.example.yaml), namespace and pod labels, trusted DNS and CA, isolated Postgres and transaction pool, certificates, private controller, admission restrictions, lease operator, registry pull access, monitoring and effective network-denial evidence. Confirm dashboard build and runtime origins, synthetic identities, mobile audiences, signing and update isolation. Keep all providers closed.
3. **Data steward and recovery owners** must deliver a representative irreversibly sanitized pre-205 clone, independent encrypted backup and restore evidence, agreed RTO/RPO and lock budgets. The [aggregate measurement SQL](../infrastructure/tekron-staging/measure-205.sql) was prepared only. No SQL was executed. Rehearse the exact release, record downtime, blocking and aggregate repair impact, prove recovery and document approval.
4. **Operations and QA** must demonstrate a complete legacy writer and worker drain, exclusive migration ownership and guarded cutover. Never reintroduce legacy writers after 204. Keep access frozen through 205 and readiness. Require private hosted workflow acceptance, targeted business and session checks, monitored load, recovery sign-off and the M5 leadership decisions. Real integrations and physical-device acceptance require separate approval. No automatic promotion follows.

## M7.3 · Local backend images verified offline

**Three local builds passed static inspection. Staging remains on hold.** Docker 29.2.0 and Buildx 0.31.1 on arm64 loaded Linux amd64 images from the unchanged M7.2 tar. No release tag, registry push or deployment. The first anonymous registry request timed out during TLS negotiation. The unchanged retry succeeded. No application or Dockerfile changes were needed.

**Historical M7.3 inputs.** The earlier 626-file inventory SHA-256 was `69f1a64f36c39e1a8aa2dae6c9c87760d5d89f176532579a30333f41975489f4`. The historical tar SHA-256 was `11526a3b450c8bba7c3e12a78a3f196d00b6dd0f378cf24530367f3599471fc2`. Both matched M7.2. These historical local image inputs are superseded for the current tree by the regenerated 628-file context and its 206-migration fingerprint above and below. For each component in `go-api`, `go-worker`, `migrate`, the build used the following command with the saved tar as standard input.

```sh
docker buildx build --platform linux/amd64 --load --progress=plain \
  --iidfile "$PRIVATE_DIR/$component.id" --build-arg GIT_COMMIT=LOCAL-ONLY-M7.3-UNAPPROVED \
  -f "docker/Dockerfile.$component" - < "$CONTEXT_TAR"
```

| Stage | Pinned base |
|---|---|
| API and worker build | `golang:1.27.5-alpine@sha256:5f45016684b61f62471a0fb44e9f5db16a4583df2cd2897c8e601123415c124d` |
| API and worker runtime | `gcr.io/distroless/static-debian12:nonroot@sha256:afa5c872c891853ca7fcf1f12c3edb23f7eeef36189728842dd51042ff57f7ab` |
| Migration build and runtime | `node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400` |

| Image | Local image ID | Runtime user | Entrypoint |
|---|---|---|---|
| [API](../docker/Dockerfile.go-api) | `sha256:1f3e7ed0c3d066626e15421b48d0a5f94a6f310039c0e118064781e00a41d2a6` | `nonroot:nonroot` | `/usr/local/bin/nst-api` |
| [Worker](../docker/Dockerfile.go-worker) | `sha256:687eff1dd006cc13dc6bf0ef5ec1565721328ea7db373e07e9ea24c03b6cb610` | `nonroot:nonroot` | `/usr/local/bin/nst-worker` |
| [Migration](../docker/Dockerfile.migrate) | `sha256:0165353d75a0c80d3848fd63e855acf798ba533e0f53b274d2db0a876bd290cb` | `node` | `docker-entrypoint.sh` |

All three image configurations reported `linux/amd64`, a nonzero runtime UID in the exported account database and OCI revision `LOCAL-ONLY-M7.3-UNAPPROVED`. Go title, description and source labels matched their Dockerfiles. The migrator carried the revision label only. Filesystems were exported from network-disabled containers confirmed in the never-started `created` state and subsequently removed.

- Both Go images had executable amd64 ELF files, no extra CMD, CA certificates and Asia/Kolkata zoneinfo. Static Go build metadata confirmed Go 1.27.5, the intended `cmd/api` and `cmd/worker` packages, Linux amd64 and CGO disabled. Binary SHA-256 values were `384948c75174e489941571ec40b7d9dc90cb55cd6de1d47f998b316c980cc70c` for API and `cf2fc66502d4b33f8cbbcbaa88a321dc3b3281605efc885deb5788593116e7a3` for worker.
- Migration working directory was `/app`. Inspected CMD only — `node packages/database/node_modules/prisma/build/index.js migrate deploy --schema=packages/database/prisma/schema.prisma`. Both the default command and the [Job helper](../scripts/deploy-migration.sh#L468) wrapper at `/app/node_modules/.bin/prisma` resolve to Prisma 5.22.0. CLI JavaScript SHA-256 was `ff0102cdfadfecb884c5f0b6e43661f4ef2a31917dbfad3157236ba8e8532388`. Node, OpenSSL and the Linux musl OpenSSL 3 schema engine were executable amd64 files. Build-time Prisma generation did not execute migrations.
- The full Prisma directory matched all 210 packaged inputs of that historical local build byte for byte, including three view definitions, the migration lock, schema and the ordered SQL files present then. Schema SHA-256 was `fb348bf14b6c64f25a9612b94bc8ec709a58680680c6f63cd673ffe537a00981`. Those historical images predate [migration 206](../packages/database/prisma/migrations/20261224003900_tekron_support_ticket_scope/migration.sql). The current [recorded manifest](../scripts/tekron-migrations.sha256) covers 206 ordered SQL files at fingerprint `206 660833bdeddf64225baa13bb91f66cfc8ac00695ef9a51a3f66fd81ba30981c1`; rebuild and verify the migration image against the regenerated context before approval.

**Remaining gates.** Release engineering must approve the complete source and pinned inputs and reproduce all four images with a matching reviewed revision, verified provenance, scans and registry digests. Local IDs cannot replace those digests. The [configuration matrix](tekron-m7-staging-config-matrix.md), staging-only infrastructure, BusyBox pin, controlled egress, delivery containment and approvals remain open. Startup, database connectivity, queue behavior and migration execution were deliberately excluded. Require the representative sanitized restore and timed 205 rehearsal, drain legacy writers and in-flight work before 204, and keep legacy writers out after guarded cutover.

## M7.2 · Local dashboard image verification

**Local Linux amd64 build and network-isolated smoke test passed. Staging remains on hold.** Docker 29.2.0 with Buildx 0.31.1 on arm64 loaded the image locally. No registry push or deployment. The revision and origins below are deliberately unsuitable for release.

| Input | Exact local value |
|---|---|
| Builder and runner | Official `docker.io/library/node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400` via `NODE_IMAGE`. Candidate reused from the migration Dockerfile. Local runtime Node 22.24.0 |
| Recipe | `docker buildx build --load --platform linux/amd64 -f docker/Dockerfile.dashboard` with filtered tar on stdin and the five build arguments in this table |
| `GIT_COMMIT` | `LOCAL-ONLY-M7.2-UNAPPROVED` verified in the OCI revision label |
| `API_INTERNAL_URL` | `http://api-internal.m72.invalid` |
| `NEXT_PUBLIC_API_URL` | `https://api.m72.invalid` |
| `NEXT_PUBLIC_APP_URL` | `https://dashboard.m72.invalid` |
| **Final local image ID** | `sha256:4c0e2dc2ea2dc552f8f13f86396af9f7a734f9d20210893c2209cd381217e401` |
| Historical M7.2 626-file inventory SHA-256 | `69f1a64f36c39e1a8aa2dae6c9c87760d5d89f176532579a30333f41975489f4` |
| Historical M7.2 context tar SHA-256 | `11526a3b450c8bba7c3e12a78a3f196d00b6dd0f378cf24530367f3599471fc2` |

The first build reused the exact M7.1 filtered inventory and tar hashes below. Image `sha256:d53d24da6e95bef26a9f3c4f7dce02a793bc248b8307f8a634c61158439a662d` started, but the default site origin remained in the author link and privacy-policy copy. [Layout metadata](../apps/dashboard/app/layout.tsx#L61) now uses the configured site URL. The [privacy-policy notice](../apps/dashboard/app/%28app%29/admin/privacy-policy/page.tsx#L525) uses the public app origin with a relative-path fallback. Only these two inputs changed for the rebuild. Use the updated hashes above for this local candidate.

- Next compiled, type-checked and generated 62/62 pages. Package downloads recovered after connection resets. Prisma warned about OpenSSL detection during generation. No database runtime claim follows from this test.
- Ran as `node` with `--network none`, no published ports, `HOSTNAME=127.0.0.1`, `NEXT_TELEMETRY_DISABLED=1` and no runtime URL overrides. Container-local `GET /api/health` returned 200, status `ok`, service `nst-dashboard` and a parseable timestamp. Test containers stopped.
- All 12 compiled rewrite destinations matched the synthetic internal API and original route paths. Both synthetic public origins appeared in client JS. The internal origin was absent from client JS. The prior default site origin was absent from the checked client chunks and static HTML. No upstream request, provider test or hosted validation was attempted.

**Next gate.** Release engineering and Web must approve the updated source, base digest, actual staging origins and internal transport, then rebuild with an approved matching revision and verify artifact provenance. The local ID cannot stand in for a published staging digest. M7.1 provisioning, BusyBox pin, egress controls, sanitized 205 rehearsal and legacy-writer drain requirements remain open.

## M7.1 · Local build inputs verified, staging on hold

This historical update supersedes the dashboard wiring and build hashes below. M7 remains the historical baseline. The saved source inventory and tar matched M7. Rechecking only the historical 626 build inputs found one change, [Dockerfile.dashboard](../docker/Dockerfile.dashboard). Both stages accept the same `NODE_IMAGE` override. Next receives the internal rewrite and public canonical origins during build. The runner records `GIT_COMMIT`. No full source rescan or hosted verification was performed by that historical update.

| Historical M7.1 staging build input | SHA-256 |
|---|---|
| Historical 626-file context.jsonl | `cfc56d58a9bc5f6e2299be924b6daf004c28bc719bbf42f6d416e497b4048afd` |
| Historical context.tar using the M7 recipe | `d950d96522fd2e3f770759c83d5e1b414fdc23cb72af2792f97495d04283af55` |
| [Offline staging dashboard renderer](../scripts/render-tekron-staging-dashboard.py), retained with release tooling outside the image context | `fe55d0077de62cf4c17693baa9fd4d42247d99e3873bacb1d49c8cbe5f42b6bb` |

**Next action.** Platform and Web must approve the exact source revision, digest-pinned Node base and BusyBox image, staging origins and internal service transport. The existing staging preflight allows HTTP on the cluster-local API service. Verify isolation and any required mesh encryption before use. Never rely on the default floating Node tag or inferred URLs for staging.

For the approved dashboard build use the verified context with `docker/Dockerfile.dashboard`, passing `NODE_IMAGE` as an approved digest-qualified Node Alpine reference, `GIT_COMMIT` as the matching full revision and all three URL build arguments from the [matrix](tekron-m7-staging-config-matrix.md). Once verified image digests exist, render **offline** with `python3 -B scripts/render-tekron-staging-dashboard.py --dashboard "$DASHBOARD_DIGEST" --busybox "$BUSYBOX_DIGEST"` using PyYAML 6.0.5. Both arguments must be approved SHA-256 digest strings including their algorithm prefix. Compare all three rendered environment fields to the build inputs. Keep the separate render and checksum with the release evidence. The Go overlay alone still omits the dashboard. No workflow was changed.

Local checks now cover all 206 migration hashes, build declarations, deterministic rendering with synthetic digests, selectors, ports, namespace, origins and four missing or invalid digest cases. The dashboard image was not built or run. All 21 provisioning inputs remain unverified. Staging-only artifact provenance, TLS, scoped RBAC, private ingress and egress enforcement, worker delivery containment, the representative sanitized 205 rehearsal, recovery evidence and owner approvals remain blocked. Keep public registration closed, payments off and delivery blocked. Drain legacy club writers and in-flight work before 204, keep them stopped through 205 and guarded API readiness, and never restore legacy writers.

## M7 baseline

**HOLD — local source candidate prepared, hosted release blocked.** Branch `tekron`, inspected at `c6f81ef0be7629c9084406f6eecce0bacbc910e5` with substantial changes outside Git history. No remote state was queried. No deployment, credential use, registry operation or Git mutation occurred.

**Next action.** Release engineering should reproduce the local candidate below, review its full path and exclusion lists with the owners of the 82 edits and 214 untracked files, then record approval of the exact input hashes. Platform must supply a staging-only way to identify and build that source without triggering production. Request an independently sanitized, representative clone and the deployed artifact inventory from the DBA and platform owners in parallel. Do not start migration or deployment work from the current HEAD.

## Decision register

| Blocking condition | Evidence needed to release the hold | Owner |
|---|---|---|
| No immutable revision represents the candidate | Approved full-source inventory, protected revision matching the reviewed tree, separate staging build path, pinned dependencies and base images, immutable API, worker, migration and dashboard digests with provenance, SBOM and scan dispositions | Release engineering |
| Default automation cannot safely promote this worktree | [Go workflow](../.github/workflows/go-deploy.yml#L33) publishes on successful main CI and can proceed to production. Manual staging expects already published images for a commit. It does not build local edits or drain writers. [Dashboard workflow](../.github/workflows/deploy.yml) targets the other namespace. Require a reviewed staging-only plan with no promotion or OTA side effects | Platform |
| 21 inputs missing from the empty rehearsal | Complete the [configuration matrix](tekron-m7-staging-config-matrix.md), verify separate effective projections, DNS, private access, TLS on all hops, workload identity, registry pulls, scoped RBAC and an approved closed-egress policy | Platform, identity and security |
| Incomplete staging infrastructure | The [Go base](../infrastructure/kubernetes/go/base/kustomization.yaml) renders 11 resources including the API and worker, two services, four policies, ingress, API disruption budget and config. No dashboard, database, pooler, migration Job, Secrets, TLS certificate, backup or monitoring stack is provisioned by it. Prove isolated equivalents and verify the service selectors | SRE and DBA |
| Client builds can pick non-staging destinations | [Dashboard Dockerfile](../docker/Dockerfile.dashboard) uses floating Node 20 Alpine tags, broad COPY and only the public API build argument. [Next rewrites](../apps/dashboard/next.config.ts) resolve the internal API at build. Existing [dashboard YAML](../infrastructure/kubernetes/dashboard-deployment.yaml) uses a different namespace and legacy key. Require pinned bases, explicit build/runtime origins, reviewed canonical links, private routing, staging dashboard manifest and digest. Confirm [mobile profiles](../apps/mobile/eas.json), signing and update isolation separately | Web, mobile and platform |
| Side effects cannot be assumed disabled | Both [network policies](../infrastructure/kubernetes/go/base/network-policies.yaml) permit destination-unrestricted TCP 443. Additional restrictive policies alone cannot cancel existing allows. Prove effective egress controls including DNS, dashboard and jobs. Worker requires an Expo token and actually processes queues. With production validation, `noop` selects [failingMailer](../services/backend/internal/worker/tekron_jobs.go#L33). Synthetic jobs may fail or retry. Approve containment and expected failures before startup. A clean successful mail-sink run remains blocked | Network, messaging, finance |
| Upgrade and recovery safety unproven at scale | Representative sanitized clone, measured 205 impact, successful restore and recovery drill, current and rollback digests, tested drains and compatibility, DBA lock and outage budget, signed go/no-go | DBA, SRE and service owners |
| Acceptance and institutional decisions outstanding | Restricted hosted rehearsal, OAuth client acceptance, staff authority decisions, monitored load forecast, independent database/security sign-off. Separate approval required for any provider or real-device testing | QA, security, fest leadership |

These are staging entry and acceptance gates. A private offline rehearsal does not authorize opening registration or enabling any provider.

## Worktree and release inventory

[Initial M5 handover](tekron-m5.md), [M6.7 report](tekron-m6-security-audit.md), [M4 gate owners](tekron-m4.md#external-gate-owners), [operations](tekron-operations.md), [load plan](tekron-m5-load.md) and [recovery guidance](disaster-recovery/DATABASE_BACKUP_AND_RESTORE.md) were reconciled with the current files. Local worktree inventories are not part of the release documentation. The historical scan covered every tracked and non-ignored untracked file, including the 81 Markdown documents. Deployment and configuration review included the root guides, prior phase reports, workflows, Dockerfiles, Compose, overlays, standalone resources, runner scripts, config loaders and client build inputs. Historical examples and old counts are evidence for their own revisions only.

| Initial scope | Tracked | Modified within tracked | Untracked |
|---|---:|---:|---:|
| Root files, .github, .husky, .vscode | 35 | 5 | 0 |
| apps | 511 | 19 | 60 |
| docker | 9 | 3 | 0 |
| docs | 33 | 6 | 27 |
| infrastructure | 29 | 0 | 0 |
| packages | 223 | 7 | 49 |
| play-store-assets | 14 | 0 | 0 |
| scripts | 17 | 1 | 6 |
| services | 160 | 30 | 67 |
| tests | 16 | 11 | 5 |
| **Total before M7 documentation** | **1,047** | **82** | **214** |

There were 965 unchanged tracked files, zero staged changes, zero deletions and no tracked links or submodules. The index alone omits 44 migrations and parts of the handlers, worker, generated queries, fixtures, dashboard and tooling. Adding these two M7 reports gives 1,263 source paths and 216 untracked files if nothing else changes. Neither report enters the image build context.

### Handling and exclusions

- Keep the full reviewed source and test bundle under restricted access. Preserve [normalized schema](../services/backend/db/schema.sql), SQL queries, Prisma schema and migrations, 13 generated sqlc files, [Go OpenAPI](../services/backend/internal/http/openapi/openapi.gen.go), [TS OpenAPI](../packages/shared/src/generated/openapi.ts), the [spec](../services/backend/api/openapi/openapi.yaml), module sums and lockfile. Regenerate and compare in a disposable copy. The full audit record includes CI and recovery scripts, tests and operational evidence. Runtime images need only the outputs of their specific build.
- The ignored-path scan counted 253,538 entries at inspection, dominated by dependencies and caches. Never package ignored paths by default. Four ignored dotenv files exist at root, dashboard, mobile and database package level. Only assignment names were inventoried. They include privileged database, signing, OAuth and unrelated provider settings. Their contents, current shell values and local credentials are unusable as staging evidence. Reconcile any necessary ignored input such as `packages/config/test-preload.js` before relying on local tests.
- Exclude real or example secrets, env files, private keys, certificates, signing profiles, kubeconfigs, dumps, load accounts, logs, local fixtures, QA launchers, admin tools, seeds, test outputs, repository metadata, reports, IDE settings, package stores, generated Prisma clients, `node_modules`, `.next`, `.expo`, `.turbo`, dist/build, native build caches and generated mobile projects. Preserve authored mobile modules in reviewed source. Do not send the working directory as a Docker context. [Ignore rules](../.dockerignore) alone do not enforce these boundaries.
- Static name and pattern checks found connection-string examples in CI, templates, docs and tests, certificate notation in recovery docs, token-like test literals in mailer tests, and developer paths in documentation. The dashboard includes a site-verification HTML asset. Keep it out of staging. Review the 47 binary assets (PNG, ICO and JPEG), fixed OAuth IDs, web origins, provider defaults and mobile links. No credential was tested. Pattern checks cannot certify absence of secrets, validate asset rights or cover Git history. Require independent secret and artifact scanning with redacted output.
- Existing whitespace findings remain in `AGENTS.md` and Phase M, Q, R and S1 reports. They predate this assessment. No source, config, migration, workflow or generated file was edited.

## Migration and runtime contract

The ordered first 200 SQL files reproduce M5's fingerprint. The first 204 reproduce M6.6. All six subsequent files relative to M5 are included in the local context. Each link points to the exact SQL. The [manifest](../scripts/tekron-migrations.sha256) matches all 206. This is static consistency and prior disposable evidence. Confirm effective ownership, ACLs, RLS and installed versions on the isolated clone.

| Order | Required matching behavior and evidence |
|---|---|
| [201 · role boundaries](../packages/database/prisma/migrations/20261224003400_tekron_m63_role_boundaries/migration.sql) | Worker column allowlists, function grants, reporter identity, fixed winner lookup and reference-table restrictions. Compare [jobs](../services/backend/internal/worker/tekron_jobs.go), [project insert](../services/backend/internal/modules/projects/projects.go#L707), [SSE](../services/backend/internal/modules/sse/ticket.go) and [pgTAP](../packages/database/tests/pgtap/tekron_m63.sql). Keep attendance execution on the API. |
| [202 · job scope](../packages/database/prisma/migrations/20261224003500_tekron_m64_job_scope/migration.sql) | Restrictive job predicates, SSE ticket policies and narrower helper execution. Verify [transaction identity](../services/backend/internal/database/rls.go), [fixture](../services/backend/tests/integration/tekron_m64_test.go) and expired-only cleanup. Three academic/audience reference tables rely on grants. |
| [203 · lease ownership](../packages/database/prisma/migrations/20261224003600_tekron_m65_lease_ownership/migration.sql) | [Worker](../services/backend/internal/worker/tekron_jobs.go#L140) claims, binds and finishes by job, attempt and token. Check [notification restoration](../services/backend/internal/modules/notifications/enqueue.go), [sqlc lease redaction](../services/backend/db/sqlc.yaml) and [stale/cross-worker tests](../services/backend/tests/integration/tekron_m65_test.go). No legacy consumers after switch. Shared worker credentials and trusted transaction identities remain assumptions. |
| [204 · club sessions](../packages/database/prisma/migrations/20261224003700_tekron_m66_club_sessions/migration.sql) | User-before-token locking and an atomic membership trigger replace old callback writes. [Club code](../services/backend/internal/modules/clubs/clubs.go), [refresh service](../services/backend/internal/auth/service.go#L323), [rollback tests](../services/backend/tests/integration/tekron_m66_test.go). Legacy writers double-increment and may revoke a fresh login. Unguarded M6.6 on 203 leaves sessions active. |
| [205 · repair and guard](../packages/database/prisma/migrations/20261224003800_tekron_m67_club_rollout/migration.sql) | [API startup](../services/backend/cmd/api/main.go#L110) and all four writes use [the guard](../services/backend/db/queries/phase_e_clubs.sql#L93). Missing 205 blocks startup. [Concurrency test](../services/backend/tests/integration/tekron_m67_test.go), [guard tests](../packages/database/tests/pgtap/tekron_m67.sql) and [historical rehearsal](../scripts/tekron-m67-rollout.sh) cover local fixtures. |
| [206 · support ticket scope](../packages/database/prisma/migrations/20261224003900_tekron_support_ticket_scope/migration.sql) | Receipt-bound SELECT and current-user open-ticket INSERT policies on `support_tickets`. Verify transaction-local receipt setting in the [support handler](../services/backend/internal/modules/support/support.go), [ticket queries](../services/backend/db/queries/tekron.sql) and [integration fixtures](../services/backend/tests/integration/tekron_14_0_incidents_test.go). |

### Mandatory rehearsal before any live application

1. Data stewardship must provide a **representative, irreversibly sanitized clone** through an approved process. No raw records, real contact details, OAuth subjects, reusable token hashes, payment references, provider payloads, push destinations or original audit JSON may enter this environment. Preserve synthetic relational keys, matching JSON IDs, chronology, rotation lineage, deletions, distributions, table sizes, index statistics and contention. Keep this timing dataset separate from the small functional fixtures. If that fidelity is unavailable, the gate stays closed.
2. DBA verifies independent cluster and storage identities, network denial, backup integrity, snapshot time, role bootstrap, extensions, migration history and ownership. Restore to isolated infrastructure. Check [global dependencies](../infrastructure/postgres/bootstrap-cluster-roles.sql), the historical `nst_events` database-name grants and forced RLS. Confirm no links to shared databases or production roles. Compare applied migration checksums and unexpected failed entries to the whole chain. Apply only pending migrations in order using the reviewed migration image. Rehearse a fresh install separately.
3. On a restored pre-205 checkpoint, compute **aggregate-only** baselines using the exact 205 changes and families predicates. Record affected distinct users, families, active and expired rows, later independent logins, soft removals, audit-only changes, discarded history, expected version increments and remaining unaffected controls. The cutoff uses the latest retained change. The oldest retained token identifies a family with a live descendant. The repair updates each selected user once and revokes all unrevoked rows of selected families. Other refresh families survive, but prior JWTs for the affected user become stale. Missing ancestors, hard deletes, metadata updates and commit timing can cause misses or extra reauthentication.
4. Measure whole Job time and 205 time separately, time waiting for and holding row/table locks through commit, blocked sessions, request latency, cancellations, deadlocks, resource and WAL growth and replication lag. Use aggregate lock sampling and transaction timestamps without SQL text or row identifiers. Rehearse quiescent and bounded overlapping rotation cases on separate restored copies. Compare aggregate notice and post-state to baseline. Enforce READ COMMITTED, full visibility, trigger owner and TEMP privileges. The migration sets a 5-second lock wait and 90-second statement timeout. Neither bounds total cutover duration. Check the helper's 300-second Job budget and a separate 204 DDL lock budget against measured results.
5. Prove abort and restart from a known checkpoint, including failed 205 with 204 retained, runner history reconciliation and guarded readiness. Restore independently, compare counts and grants, record observed RPO and RTO and prove point-in-time recovery where required. Get signed budgets and exception dispositions. Unexpected impact, lock waits beyond budget, inconsistent history, failed rollback or missing restore evidence stop the release. Never edit old SQL, weaken restrictions or automatically replay a completed migration.

## Reproducible source and packaging procedure

Run from the repository root on a stable, reviewed tree with private temporary storage. Record status with `git status --porcelain=v1 -uall`, `git diff --name-status`, `git diff --cached --name-status`, `git ls-files --deleted` and `git rev-parse HEAD`. Reject unexplained changes, links, submodules, deletions or conflicts. A HEAD archive, patch alone or tracked-file copy omits essential inputs.

Save the following tested Python 3.14 recipe outside the repository as `$PRIVATE_DIR/pack.py`. Use a fresh output directory for each pass. The two JSONL files are restricted source and build inventories containing path, normalized executable mode and SHA-256. The uncompressed GNU tar uses sorted regular files and fixed metadata. Keep the output private and reject the entire run on errors. Compare both digests to the recorded reference even if both runs agree. Recheck allowlisted paths and contents before sharing anything. It is a build input for server, web and migration builds. It contains only the mobile workspace manifest, with native delivery held separately.

```python
import hashlib, io, json, os, pathlib, re, stat, subprocess, sys, tarfile
P = pathlib.Path
out = P(sys.argv[1]).resolve()
if out == P.cwd() or P.cwd() in out.parents:
    sys.exit("Use a new private directory outside the repository")
out.mkdir(mode=0o700)
def git(*args):
    return subprocess.check_output(["git", *args])
if git("branch", "--show-current").strip() != b"tekron":
    sys.exit("Wrong branch")
names = git("ls-files", "-co", "--exclude-standard", "-z").split(b"\0")[:-1]
fixed = set("""package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json
apps/mobile/package.json apps/dashboard/package.json apps/dashboard/next.config.ts
apps/dashboard/tsconfig.json apps/dashboard/proxy.ts apps/dashboard/postcss.config.mjs
services/backend/go.mod services/backend/go.sum packages/database/prisma/schema.prisma
packages/database/prisma/migrations/migration_lock.toml""".split())
allow = re.compile(r"""docker/Dockerfile\.(go-api|go-worker|migrate|dashboard)
|services/backend/(cmd/(api|worker)|internal)/[\w./-]+\.go
|packages/(config|shared|database)/(package|tsconfig|tsconfig\.base)\.json
|packages/config/(eslint|prettier)\.config\.js
|packages/(shared|database)/src/[\w./-]+\.ts
|packages/database/prisma/migrations/(?:\d{14}|\d{8})_[\w.-]+/migration\.sql
|packages/database/prisma/views/public/\w+\.sql
|apps/dashboard/(app|components|hooks|lib|providers|public)/.+\.(ts|tsx|css|svg|png|ico)
""", re.X)
source, selected, migrations = [], [], []
with tarfile.open(out/"context.tar", "x", format=tarfile.GNU_FORMAT) as tar:
    for name in sorted(map(os.fsdecode, names)):
        path = P(name)
        mode = path.lstat().st_mode
        if not stat.S_ISREG(mode) or path.is_absolute() or ".." in path.parts:
            sys.exit("Unexpected file type or path")
        data = path.read_bytes()
        h = hashlib.sha256(data)
        row = [name, "755" if mode & 0o111 else "644", h.hexdigest()]
        source.append(row)
        if name.endswith("/migration.sql") and "prisma/migrations/" in name:
            migrations.append((path.parent.name, h.digest()))
        if name not in fixed and not allow.fullmatch(name):
            continue
        if name.endswith("_test.go") or any(x.startswith(".") for x in path.parts):
            continue
        selected.append(row)
        entry = tarfile.TarInfo(name)
        entry.mode, entry.size = int(row[1], 8), len(data)
        tar.addfile(entry, io.BytesIO(data))
def manifest(name, rows):
    data = b"".join((json.dumps(r, separators=(",", ":"))+"\n").encode() for r in rows)
    (out/name).write_bytes(data)
    print(name, len(rows), hashlib.sha256(data).hexdigest())
manifest("inventory.jsonl", source)
manifest("context.jsonl", selected)
fingerprint = hashlib.sha256(b"".join(k.encode()+b"\0"+v for k,v in migrations))
found = f"{len(migrations)} {fingerprint.hexdigest()}"
if (len(migrations) != 206 or found != P("scripts/tekron-migrations.sha256").read_text().strip()
    or sum(r[0].endswith("/migration.sql") for r in selected) != 206
    or fixed - {r[0] for r in selected}):
    sys.exit("Reject incomplete or inconsistent context")
print(found)
print("context.tar", hashlib.sha256((out/"context.tar").read_bytes()).hexdigest())
```

```sh
set -eu
umask 077
: "${PRIVATE_DIR:?new private directory outside the repository}"
python3 "$PRIVATE_DIR/pack.py" "$PRIVATE_DIR/one"
python3 "$PRIVATE_DIR/pack.py" "$PRIVATE_DIR/two"
for f in inventory.jsonl context.jsonl context.tar; do
  cmp "$PRIVATE_DIR/one/$f" "$PRIVATE_DIR/two/$f"
done
```

| Local reference | SHA-256 |
|---|---|
| 1,257-source inventory before the two M7 reports | `3d99f93c527d703da6f8e84b9ba9824674ffcf95b59b284c8b6f3cd6fa619653` |
| 628-file build inventory | `3948e442b8f29da2ca75a01e128c522e2ebbdbd663bfa7807f42aa631a473022` |
| Deterministic build context | `ed705fa434752eca6be32f2c283d93470210327e60a874bdec81c2ac3d5bf3dc` |
| 206-file ordered name and SQL content fingerprint | `660833bdeddf64225baa13bb91f66cfc8ac00695ef9a51a3f66fd81ba30981c1` |
| Normalized public schema | `fa146c7217fc6337e37ceca587a37406fc3c124197e928f9102591b4a83e6063` |

Exclude only the two new M7 report rows when comparing to the pre-documentation inventory. Preserve the final full inventory separately. Reject any other difference pending review. An eight-digit historical migration directory is intentional. A fourteen-digit-only filter omitted that file during the first rehearsal and the count gate rejected it. Compare sorted individual hashes as well as the aggregate. Normalized schema excludes owner and ACL proof.

### Build and promotion checklist

- [ ] Retain exact inventory, hashes, toolchain versions, release owner, approvals, timestamp, exclusions and branch state in restricted evidence storage. Keep the full repository verification copy separate from the filtered Docker input. Materialize a reviewed copy by explicit path and hash verification, without Git internals, dotenv files, local caches or unrelated credentials. Use a disposable runner with an empty home, no inherited service settings and no ambient cluster access. Verify the 206-file ordered fingerprint `660833bdeddf64225baa13bb91f66cfc8ac00695ef9a51a3f66fd81ba30981c1` independently against this report. A self-consistent replacement manifest alone is insufficient.
- [ ] Run the following gates in the **full disposable verification copy**, with pinned tools and reviewed offline dependencies. The repository uses pnpm 9.0.0, Go 1.27.5, sqlc 1.31.1, Prisma 5.22.0 and PyYAML 6.0.5. Supply approved synthetic build origins with provider egress denied. Regeneration writes are restricted to the copy. Compare regenerated files with the reviewed inputs and investigate any drift.

```sh
set -eu
HUSKY=0 pnpm install --offline --frozen-lockfile
python3 -B scripts/ci/runner.py --verify-registry
KUBECONFIG=/dev/null python3 -B -m unittest scripts/ci/tekron_preflight_test.py
(cd services/backend && make fmt-check && go vet ./... &&
 go vet -tags=integration ./tests/integration/... &&
 go test -race -count=1 ./... &&
 make lint-openapi && make generate-api && make sqlc-generate)
(cd packages/shared && pnpm typecheck && pnpm test)
(cd apps/dashboard && pnpm typecheck && pnpm test && pnpm lint &&
 NEXT_TELEMETRY_DISABLED=1 pnpm build)
(cd apps/mobile && EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 pnpm typecheck && pnpm test)
pnpm exec playwright test --config tests/e2e/tekron.config.ts
```

- [ ] Repeat the full fresh install, historical rollback and restricted-role regressions on an authorized, throwaway runner with synthetic credentials only. The [CI helper](../scripts/ci/services.sh#L69) recreates databases and the pgTAP setup adds test privileges. Use an isolated Docker daemon and disposable verification checkout on `tekron` for these commands. Never point them at the rehearsal clone, shared services or staging. Set the fixture-only `TEKRON_TEST_POOLED_WORKER_URL` from the isolated pooler for the worker-specific test. Confirm expected restricted-role tests actually ran. No skipped integration test is a pass.

```sh
scripts/tekron-qa.sh --isolated --full
scripts/tekron-m67-rollout.sh
bash scripts/ci/services.sh check-sqlc-drift
bash scripts/ci/services.sh run-pgbouncer-test exec
bash scripts/ci/services.sh run-pgbouncer-test simple_protocol
bash scripts/ci/pgtap.sh
```

- [ ] Confirm the archive digest and contents before extracting it into an empty private directory. Build the two Linux commands and compare against the complete source build under identical flags and caches. Do not execute service binaries. The local rehearsal used `GOPROXY=off`, `GOWORK=off`, `GOENV=off` and the cached Go toolchain.

```sh
mkdir -m 700 "$PRIVATE_DIR/context" "$PRIVATE_DIR/bin"
tar -xf "$PRIVATE_DIR/one/context.tar" -C "$PRIVATE_DIR/context"
(cd "$PRIVATE_DIR/context/services/backend" &&
 CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -mod=readonly -buildvcs=false \
   -trimpath -ldflags="-s -w" -o "$PRIVATE_DIR/bin/" ./cmd/api ./cmd/worker)
shasum -a 256 "$PRIVATE_DIR/bin/api" "$PRIVATE_DIR/bin/worker"
```

- [ ] Only after source approval, supply the **actual** 40-character lowercase revision as `RELEASE_SHA`. Do not derive it from the current HEAD or truncate a tar hash. On a controlled builder use the filtered context with the reviewed Dockerfiles. Example local-only template for the three pinned server images follows. Do not run the migration image as part of packaging. Check the migration Job's Prisma command and dependencies in the exact image separately from its default command.

```sh
: "${RELEASE_SHA:?approved matching revision required}"
for component in go-api go-worker migrate; do
  docker buildx build --platform linux/amd64 --load \
    --build-arg GIT_COMMIT="$RELEASE_SHA" \
    --iidfile "$PRIVATE_DIR/$component.iid" \
    -f "$PRIVATE_DIR/context/docker/Dockerfile.$component" "$PRIVATE_DIR/context"
done
```

- [ ] Gate the dashboard build on resolved internal and public origins, pinned base digests and verified standalone routes. Build the reviewed dashboard definition with isolated public build parameters. Verify its provenance alongside the other images. The current Dockerfile does not wire the required internal build input. Supply a reviewed staging definition and rebaseline any changed input hashes before building that image. A runtime alias alone cannot correct baked routes. Inspect built web and mobile assets for out-of-scope links and environment leakage. No mobile publishing, registry push or release workflow is part of these instructions.
- [ ] Record source SHA, build-context digest, lockfiles, normalized schema, ordered migration manifest, selected platform, compiler and dependency versions, OCI revision labels, config IDs and immutable manifest digests. Verify separate trusted attestations, SBOMs, image scans, runtime users and absence of QA tooling. A local image ID is not a registry digest. Pinned bases alone do not guarantee byte-identical packages. Verify every digest and checksum after transfer.
- [ ] For the final offline check render with `KUBECONFIG=/dev/null scripts/render-tekron-release.sh staging "$RELEASE_SHA" >"$PRIVATE_DIR/staging.yaml"`. Inspect all references, reject floating or unresolved tags and bind migrator and dashboard separately. Extract the **packaged** API and worker as `api` and `worker` into an empty private binary directory. In the protected validator run `python3 -B scripts/tekron_preflight.py staging "$PRIVATE_DIR/staging.yaml" "$BINARY_DIR" --revision "$RELEASE_SHA"`. Exit 2 means missing inputs, 1 invalid and 0 offline checks passed only. For digest-only renders omit `--revision` and verify the revision-to-digest mapping independently. Require a separate approval before any infrastructure action.

## Staging-only validation sequence

Execute only after the corresponding gates are approved. Each step requires a timestamped result, owner and redacted evidence. Use disposable synthetic fixtures, no participant identities or reused browser sessions, no real providers and no public traffic.

1. **Isolate and prove containment.** Verify namespace and cluster identity, private ingress, TLS, deny-by-default outbound enforcement, isolated DNS, auth roster, test analytics, logs, alert receivers, queues and backups. Deny external payment, email and push destinations. Keep device tokens and provider jobs empty. Keep public registration closed at the edge and all non-test events hidden or explicitly `CLOSED`. Verify [effective state](../services/backend/internal/modules/tekronreg/intents.go#L74) including scheduled openings. Open sign-in, a UI feature flag or a disabled payment gateway cannot enforce that boundary. Test denied paths before enabling any fixture.
2. **Restore and drain.** Complete the measured clone rehearsal above. Freeze writes and drain older consumers, in-flight jobs, provider submissions and leases. Reconcile ambiguous reservations, refunds and mail individually using [operations](tekron-operations.md#uncertain-submissions) and the [read-only report](tekron-payment-reconciliation.sql) through a restricted reporting identity. Preserve permitted webhook intake and evidence where callbacks are pending. In this isolated off-mode rehearsal there must be no real callbacks. Never replay uncertain work.
3. **Coordinate migrations and writers.** Before 204, stop legacy club creation, add, role change and removal everywhere. Drain active requests, background tasks, transactions, post-commit callbacks and pre-204 refreshes. Pause new logins and refresh issuance. Verify no old replicas, delayed processes, cron invocations or autoscaler restarts can write. Coordinate one authorized migration runner using the [Lease-controlled procedure](../scripts/deploy-migration.sh) with measured deadlines. Never apply the template directly. Keep writers paused through the commit of 205. If 204 is already committed, preserve its enabled trigger. **Never reintroduce legacy writers after cutover.**
4. **Confirm schema before opening routes.** Check history, ownership, ACLs, search paths, active trigger, RLS and aggregate repair outcomes. As the restricted API role require `SELECT public.require_club_session_guard()` to succeed. Verify the worker contracts and read-only identity boundaries. Start only the matching guarded API behind private ingress. Start the matching worker after queue and network isolation, then the staging dashboard. Check internal `/health`, `/ready`, dashboard `/api/health`, service probes and protected `/metrics`. Verify unauthenticated scraping fails. Reopen only synthetic traffic after readiness and owner approval.
5. **Identity and sessions.** Use synthetic authentication in isolated tests. Real Google OAuth stays blocked pending separate sandbox consent. With approval, verify callback, consent, state, mobile audience, secure cookies, logout, domain restrictions, denied roles and redirect return. On all four club writes verify single version increments, refresh revocation and actor attribution. Check 403 for unauthorized change, rollback and retry after injected failure in a disposable copy only, and 401 for stale JWTs and refreshes. Repeat both refresh orderings, duplicate rotation, pending SSE revalidation and pool reuse after commit and rollback.
6. **Registration and payments.** On private synthetic fixtures only, allow a time-boxed free event for designated testers. Verify closed public access before, during and after. Exercise intent, profiles, last seat, duplicate submission, team joins, cancellation, waitlist and single promotion. Verify [paid registration](../services/backend/internal/modules/tekronreg/tekronreg.go#L184) and [payment operations](../services/backend/internal/modules/payment/payment.go) reject disabled payments with the expected conflict where applicable. Check no charge, provider call, new settlement, refund dispatch or unexpected hold. Reclose the fixture.
7. **Staff and QR.** Verify role and department scoping, denied event administration, permitted timing changes, ticket owner visibility, one admission, duplicate rejection, wrong event, stale code, flagged review, audit attribution, undo permissions and offline sync denial. Test camera permission only on the intended dashboard check-in route. Verify result publication, certificate issue and withdrawal. Keep event editing, cancellation, payouts and delegation within existing authority.
8. **Notifications and operations.** Observe outbox counts, deduplication, opt-outs, stale reminders, delivery windows, backlogs and dead letters. Use injected sinks only in isolated tests. The staged worker can record mail failures even when no message leaves. Verify no external requests succeed and do not treat retries as delivery. Stop if queues grow unexpectedly. Exercise lease expiry, stale completion rejection, graceful drain, listener reconnect and alert delivery to a test receiver. Track latency, 5xx, pool waits, locks, replication, auth failures, queue age, SSE drop/reconnects, check-in conflicts and provider attempts. Apply [M5 stop criteria](tekron-m5-load.md#acceptance-and-abort-criteria) only under an approved load plan. No capacity inference from smoke tests.
9. **Abort and recover.** Unexpected external delivery, wrong identity, double admission, oversell, elevated permissions, live endpoint, unexplained migration state or failed guard stops the rehearsal. Close traffic, drain and isolate, preserve redacted logs, counts, runner state and receipts. Keep [strict migration-aware rollback](../scripts/deploy-rollout.sh) and the trigger. No automatic downgrade or permissive override. After 205, rollback requires a proven compatible app/worker pair preserving the guard and lease contract. Otherwise keep writes paused and use a reviewed forward fix or independently restored isolated checkpoint with full reconciliation. Ambiguous commits require checking actual state before retry.

Fest leadership still owns the [M5 decisions](tekron-m5.md#fest-leadership-decisions) on publishing, postponement, cancellations, team and waitlist treatment, refund exceptions, delegation and missed notices. Do not expand staff rights as a staging workaround.

## Evidence from this preparation

| Local check | Observed outcome |
|---|---|
| Git inventory, migration count, prefix and full checksums | Passed. All 206 present. Five pre-existing trailing-blank-line findings in the repository-wide whitespace check remain |
| Source packaging | Two independent private builds yielded byte-identical context archives. Both filtered-context Linux commands matched the full-tree builds byte for byte |
| Static and Go checks | Default vet and integration-tagged vet passed. Race-enabled tests of config, database, clubs, mailer, check-in, payment, worker and OpenAPI produced 40 top-level passes. Five database-dependent tests and three nested live role checks skipped with no credentials |
| Offline release checks | Rendered staging locally with a HEAD substitution probe only. Ten synthetic preflight tests passed. Registry verification covered 39 registered suites, without running all 39. Render, migration and rollout scripts passed syntax checks |
| Empty-input preflight | **Blocked as expected**, exit 2 with the 21 missing names in the matrix. This used local binaries and verified no actual release revision or hosted setting |
| Not rerun for M7 | Full PostgreSQL, pgTAP, PgBouncer, migration execution, entire Go race suite, client regeneration, Node/UI/browser suites, mobile builds, Docker image builds and load. M5 and M6 results are historical evidence only |
| Not verified | Hosted staging, deployed rollback pair, sanitized clone timing, recovery and PITR, provider or device acceptance, load capacity and independent security certification |

The empty shell initially selected Go 1.25.4, below the module requirement. The successful checks used cached Go 1.27.5. A first Python run relying on PYTHONPATH failed the subprocess isolation test. Repeating with the CI-pinned PyYAML 6.0.5 available inside a private virtual environment passed all ten. No dependency was fetched. The [configuration matrix](tekron-m7-staging-config-matrix.md) accounts for all 64 names read through the two Go configuration loaders and separately covers entrypoint and client settings. The two M7 documents record the reproducible procedure and separate the configuration handoff from credentials. They are the only repository additions in this step.
