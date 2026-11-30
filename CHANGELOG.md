# Changelog

All notable changes to the **NST Events** platform will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Design System & Mobile Specification (Prism Mobile Standard v3.6.0)
- **Resolved Styling Architecture (`apps/mobile`)**: Standardized Phase 1 mobile styling on pure React Native `StyleSheet.create` + TypeScript theme tokens (`useAppTheme()`), removed unused `nativewind` and `tailwindcss` from `apps/mobile/package.json`, and deleted obsolete `apps/mobile/tailwind.config.js` (`apps/dashboard` Tailwind CSS 4.3.3 remains untouched).
- **Closed Phase 1 Mobile Implementation & Dependency Gaps**:
  - Installed Expo SDK 57-compatible `expo-haptics@57.0.3`, added disciplined fatigue-free wrapper (`apps/mobile/src/lib/haptics.ts`), wired into `Button.tsx`, `(tabs)/_layout.tsx`, `scan.tsx`, and `disputes/new.tsx`, with unit tests (`tests/haptics.test.ts`). Explicitly kept `@expo/vector-icons@15.1.1` and React Native `Animated` active for Phase 1; deferred `lucide-react-native` (+ `react-native-svg`), `react-native-reanimated`, and persistent encrypted offline storage (`SQLCipher` / encrypted `MMKV`).
  - Migrated all **211 legacy sub-12px `fontSize` declarations** across 39 mobile source files to the strict 12px floor (`0` remaining violations, `0` exceptions).
  - Implemented best-effort HTTP `Date` clock-offset synchronization (`apps/mobile/src/lib/server-clock.ts`) wired into `apps/mobile/src/infrastructure/api.ts` with RTT midpoint compensation, 1-second quantization uncertainty tracking, staleness device-fallback, anti-jump smoothing, and `AppState` foreground refresh (`tests/server-clock.test.ts`).
  - Fixed dispute deadline presentation (`apps/mobile/src/lib/dispute-deadline.ts`, `apps/mobile/app/(app)/disputes/new.tsx`): removed erroneous `session.endTime` client filter, loaded verified `event.endTime` from `GET /v1/events/:id` when available, showed neutral policy fallback when absent, and preserved backend authority for `DISPUTE_WINDOW_EXPIRED` / `U0048` (`tests/dispute-deadline.test.ts`).
  - Corrected notification badge semantics across specs and added unit tests (`tests/notification-badge.test.tsx`) proving `GET /v1/notifications/unread-count` returns an unfiltered aggregate unread count across all notification types.
- **Teams Hub Security & RLS Remediation (`SEC-TEAM-01`, `SEC-TEAM-02`)**: Added additive migration `packages/database/prisma/migrations/20261118000000_harden_teams_hub_rls_and_roster_rpc/migration.sql` (not yet deployed) tightening `Allow SELECT on teams` to visible events/memberships and introducing least-privilege batched `SECURITY DEFINER` RPCs (`get_team_member_counts`, `get_team_leader_display_names`, `get_authorized_team_rosters`) without weakening `event_registrations` or `users` RLS; refactored `apps/api/src/modules/teams/teams.service.ts` (`listTeams`, `getTeamById`) to eliminate private-leader 404/500 failures and student teammate undercounts; added `tests/unit/teams-rls-and-dto.test.ts` (6/6 passing) and runtime RLS suite `tests/integration/teams-hub-rls-closure.test.ts` (pending test DB run).
- **Native Build & Device QA Closure**: Verified real native iOS Simulator compilation (`NSTEvents.xcworkspace`, Xcode 27.2, `ExpoHaptics@57.0.3` linked) and Android Debug APK compilation (`app-debug.apk`, 254 MB, Gradle 9.3.1, `expo-haptics@57.0.3` autolinked); published `NATIVE_BUILD_REPORT.md` and `DEVICE_QA_CHECKLIST.md` (19 physical device QA cases marked OPEN).
- **Synchronized Specifications & Reclassified Audits (v3.6.0)**: Closed remaining design-spec contradictions (manual fallback principle, Past History recorded-only glossary, `CLOCK_SKEW` future decision, non-speculative `QR_EXPIRED` copy), removed obsolete `apps/mobile/nativewind-env.d.ts`, synchronized `apps/mobile/DESIGN.md`, `DESIGN.md`, and `/Users/sohamdhande/Docs_Local/ISD/DESIGN.md`, reclassified all 20 items in `BACKEND_BUG_AUDIT.md`, and updated `scripts/verify-mobile-design.js` (24/24 passing), `VERIFICATION_LOG.md`, and `FINAL_PRISM_MOBILE_STABILIZATION_REPORT.md`.

### Security
- Hardened PostgreSQL `SECURITY DEFINER` boundaries (stripped `search_path`, dropped `TEMP` privileges).
- Improved `global_role` protection via database triggers.
- Strengthened Worker database isolation (restricted to `nst_worker`).
- Hardened QR validation with cryptographic replay protection.
- Hardened authentication rate limiting.

### Tech Debt
- **`cancel_registration` RPC Bug (Phase 19D)**: The legacy PostgreSQL RPC for `cancel_registration` incorrectly updates the registration state to `CANCELLED` before evaluating whether the previous state was `REGISTERED`, resulting in waitlisted users never being promoted. This must be addressed in a future backend migration phase.

### Infrastructure
- Hardened Kubernetes security contexts (unprivileged, read-only root).
- Restricted PostgreSQL network ingress via `postgres-network-policy`.

### Testing
- Expanded security regression coverage for RLS under concurrent loads.
- Isolated Phase 19 experimental logic to prevent pipeline pollution.

## [1.0.0] - 2026-08-07

### Changed
- Transitioned API and background worker output to structured JSON logging.

### Removed
- Cleared legacy scaffolding, unused stubs, and development artifacts from the repository.
- Dropped external messaging queue extensions from local Docker environments in favor of native solutions.

### Infrastructure
- Added explicit CPU and memory resource constraints to Kubernetes deployment manifests.
- Added HTTP liveness probes to API and Worker deployment configurations for readiness verification.
- Aligned worker service ports across local and containerized environments.

## [0.7.0] - 2026-08-07

### Added
- React Native mobile application structure and routing foundation.
- Mobile registration and live event integration hooks communicating with the API.
- Device push token registration hooks for mobile clients.
- Client-side Server-Sent Events (SSE) connection manager maintaining resilient realtime subscriptions.

## [0.6.0] - 2026-08-07

### Added
- Server-Sent Events (SSE) transport layer API for streaming realtime state changes.
- PostgreSQL `LISTEN/NOTIFY` triggers broadcasting database row updates to connected API clients.

## [0.5.0] - 2026-08-07

### Added
- Registration API supporting capacity validation and enrollment workflows.
- Teams API enabling team creation and roster management.

## [0.4.0] - 2026-08-07

### Added
- Push notification dispatch service leveraging Expo Server SDK.
- Dedicated background worker process for asynchronous task execution.
- Dead-letter queue endpoints for monitoring and replaying failed background tasks.

## [0.3.0] - 2026-08-06

### Added
- Role-Based Access Control (RBAC) authorization middleware.
- Users and Clubs APIs for account and membership management.
- Event system API for scheduling and metadata management.
- Attendance API supporting TOTP-based QR code generation and validation.
- GPS coordinate and accuracy validation for physical check-ins.
- Offline synchronization endpoints for batched attendance records.
- Dispute resolution and manual override endpoints for attendance anomalies.
- Leaderboard API calculating points from event participation.

### Fixed
- Corrected database schema drift and enforced Row-Level Security (RLS) policies on core tables.

### Security
- Added `nst_app` database role and audit triggers restricting direct schema access.

## [0.2.0] - 2026-08-05

### Added
- Google OAuth login flow (`GET /auth/google`, `GET /auth/google/callback`) with domain restriction to `@adypu.edu.in` and `@newtonschool.co`
- JWT access tokens (HS256, 15-minute expiry, `sub`-only payload)
- Opaque refresh tokens with SHA-256 hashing, 30-day expiry, HttpOnly/Secure/SameSite=Strict cookies
- Refresh token rotation (`POST /auth/refresh`) with family-based theft detection and a 5-second grace window to prevent false positives on concurrent requests
- Logout endpoint (`POST /auth/logout`) with token revocation and cookie clearing
- `authenticate` middleware for protected routes
- `withUserContext(userId, fn)` Prisma transaction wrapper for RLS session variable injection
- OAuth CSRF protection via signed `state` cookie
- Index on `refresh_tokens.family_id` for efficient family-wide revocation queries

### Fixed
- Concurrent OAuth signup race condition (P2002 on `email` unique constraint) now recovers by re-fetching instead of failing
- `COOKIE_SECRET` isolated from `JWT_SECRET` (previously conflated)

### Security
- Soft-deleted users (`deletedAt IS NOT NULL`) rejected at both login and refresh

## [0.1.0] - 2026-08-04

### Added
- **Database Schema**: 19 domain tables and 15 canonical enums implemented via Prisma ORM in `packages/database`.
- **Initial SQL Migration**: `20260803000000_init` initial schema migration SQL with PostGIS, constraints, and composite indexes.
- **Database Seed Script**: Fully idempotent seeding script for development and integration environments across all 18 target domain entities.
- **Workspace Architecture**: Monorepo structure using `pnpm` workspaces and `Turborepo` comprising `apps/api`, `apps/dashboard`, `apps/mobile`, `apps/worker`, `packages/database`, `packages/shared`, and `packages/config`.
- **CI/CD Pipeline**: GitHub Actions workflows for continuous integration (`ci.yml`) and automated deployment (`deploy.yml`).
