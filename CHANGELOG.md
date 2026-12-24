# Changelog

All notable changes to **QueueLess** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project intends to use [Semantic Versioning](https://semver.org/spec/v2.0.0.html) once code releases begin.

---

## [0.12.3-alpha] — 2026-12-24

### Fixed & Improved — Customer Call Audio Alerts, 3× Two-Tone Chime, Vibration & Banner Acknowledgement

- **Root Cause Fixed (`client/src/utils/turnAlerts.js`, `client/src/pages/customer/LiveTokenPage.jsx`):**
  - Replaced the ephemeral, quiet single `0.08` sine beep (which closed its `AudioContext` after 600 ms and failed when suspended asynchronously) with a **single persistent reusable `AudioContext`** controller that resumes cleanly inside user gestures, listens for `statechange` interruptions, reports honest audio status (`enabled`, `blocked`, `error`, `unsupported`), and disposes cleanly on unmount.
  - Replaced the tone with a louder, warm, hospital/clinic/salon-friendly **two-tone bell chime** (`E5 659.25 Hz` → `A5 880 Hz` with subtle 2nd harmonics, smooth attack/release envelope, `peakGain = 0.55`, and `DynamicsCompressor` soft-limiting) — played **3 times** with short gaps (`0.38s`) on new `TURN_CALLED` events and **1 time** on `Test sound` / confirmation.
  - Added safe phone vibration (`navigator.vibrate([220, 120, 220, 120, 320])` on calls, `[120]` on test) where supported, strictly respecting device volume controls and browser mute/autoplay rules.
  - Added a **`Test sound`** button working independently of Socket.IO (even offline or before enabling alerts) alongside **`Enable alerts` / `Re-enable audio`**.
  - Added persistent `sessionStorage`-backed call deduplication keyed on `${token_code}::${called_at}` across both `token:updated` and `notification:created` (`TURN_CALLED`), preventing duplicate sounds, reconnect replays, and refresh replays (while still alerting on a brand-new recall with a new `called_at`).
  - Kept the large green **`YOUR TURN NOW`** sticky banner visible until the customer clicks **"Got it — heading over"** (persisted per call event) or the token status changes away from `CALLED`.
- **Tests (`tests/server/p14-audio-alerts.test.js`):**
  - Added automated unit + live Socket.IO contract tests verifying oscillator frequencies/harmonics, `peakGain = 0.55`, 3× chime timing, persistent `AudioContext` reuse/resume/disposal, blocked/unsupported error reporting, vibration fallback safety, refresh/reconnect deduplication, banner acknowledgement persistence, and identical `called_at` / `created_at` dedupe keys across `token:updated` and `TURN_CALLED`.

### Verified

- `npm.cmd --prefix client run build`: **Passed** (`8.93s`, `1742` modules).
- `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered**, zero demo-banner leaks & strict role nav isolation passed.
- `node --test --test-timeout=15000 tests/server/*.test.js`: **63 passed, 0 failed, 1 skipped** (`11377.31ms`).

---

## [0.12.2-alpha] — 2026-12-24

### Changed & Added — Customer Token Tracking Redesign & Timezone-Aware Departure Guidance

- **Backend (`server/src/repositories/tokenRepository.js`, `server/src/services/predictionService.js`, `server/src/services/queueService.js`):**
  - Included `establishment_timezone` in `tokenDetailSelect` and `buildCustomerTokenDto(row)`.
  - Added pure `computeDepartureGuidance({ now, windowStartIso, travelTimeBufferMinutes, timeZone })` returning `HEAD BACK NOW` whenever recommended departure is now or in the past, or formatted in the establishment's IANA timezone (falling back safely to `UTC`).
  - Exposed `establishment_timezone`, `should_head_back_now`, `departure_recommendation`, `server_now`, `called_at`, `service_started_at`, `completed_at`, and `cancelled_at` on customer token DTOs while preserving `recommended_return_prompt_at` for backward compatibility.
  - Updated `formatDelayShiftMessage` to format delay-alert windows in the establishment's IANA timezone instead of hardcoded `UTC`.
- **Frontend (`client/src/utils/formatters.js`, `client/src/utils/departureGuidance.js`, `client/src/pages/customer/LiveTokenPage.jsx`):**
  - Added `formatIsoTimeInTimezone` and pure, node-testable helpers `getDepartureGuidance`, `computeQueueProgress` (`Issued → Verified → Called → Served`), and `getCallAlertContent`.
  - Redesigned `LiveTokenPage.jsx` around a prominent mobile-first token hero (`token_code`, status, `Ahead`, `Serving`, `Counters`, 4-step progress bar), sticky top urgent alert (`YOUR TURN NOW — Please proceed to <counter>`) with clean state transitions (`IN_SERVICE`, `COMPLETED`, `CANCELLED`, `ABSENT`, `MISSED`), optional Web Audio chime + Browser `Notification` opt-in, honest offline notice, and `server_now` clock-offset sync.
  - Moved travel-time preference into a compact collapsible `<details>` section near the bottom clearly stating it never changes queue position, and showed `HEAD BACK NOW` instead of past departure times.
- **Tests (`tests/server/p13-customer-ux.test.js`):**
  - Added unit and HTTP/Socket.IO integration tests covering past/exact departure times, IANA timezone midnight rollovers & invalid fallback, `formatDelayShiftMessage`, client UX helpers, live staff call (`TURN_CALLED`), call cancellation, `IN_SERVICE → COMPLETED`, and offline disconnect/reconnect + REST resync.

### Verified

- `npm.cmd --prefix client run build`: **Passed** (`8.34s`, `1741` modules).
- `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered**, zero demo-banner leaks & strict role nav isolation passed.
- `node --test --test-timeout=15000 tests/server/*.test.js`: **58 passed, 0 failed, 1 skipped** (`11120.17ms`).

---

## [0.12.1-alpha] — 2026-12-24

### Fixed & Hardened — Strict Arrival-Verification Enforcement Before Calling

- **Backend (`server/src/repositories/staffRepository.js`, `server/src/services/staffQueueService.js`):**
  - Narrowed `CALLABLE_STATUSES` strictly to `ARRIVED_VERIFIED` — staff cannot call an unverified customer via either `POST /api/v1/staff/tokens/:publicId/call` or `POST /api/v1/staff/services/:serviceId/call-next`.
  - Updated `pickNextEligible` to query `status = 'ARRIVED_VERIFIED'` only, preserving `EMERGENCY → PRIORITY → NORMAL` and `queue_order_key` ordering among verified customers.
  - Direct attempts to call unverified tokens (or `call-next` when only unverified waiting tokens exist) return **`409 ARRIVAL_VERIFICATION_REQUIRED`** with an actionable message pointing to QR 2 or audited manual staff override; truly empty queues still return **`404 QUEUE_EMPTY`**.
  - Audited manual staff arrival override (`POST /api/v1/staff/tokens/:publicId/verify-arrival`, mandatory reason + immutable history) and QR 2 verification remain unchanged.
- **Frontend (`client/src/pages/staff/QueueManagementPage.jsx`):**
  - Disabled the individual **Call** button on unverified rows with clear `title` and `aria-label` cues explaining arrival must be verified first.
  - Disabled **Call next** when `0` `ARRIVED_VERIFIED` customers are waiting, and displays the ready count (`Call next (N ready)`) when verified customers exist.
- **Tests (`tests/server/p7-p8-staff.test.js`, `tests/server/p9-security-e2e.test.js`):**
  - Updated lifecycle and E2E concurrency tests (verifying both customers before concurrent `call-next`; `verified_before_call_pct: 100` and verified `EMERGENCY` called first).
  - Added dedicated test verifying `404 QUEUE_EMPTY`, `409 ARRIVAL_VERIFICATION_REQUIRED` on direct unverified/EMERGENCY bypass, QR 2 verification, manual staff override, and priority ordering.

### Verified

- `node --test --test-timeout=15000 tests/server/*.test.js`: **53 passed, 0 failed, 1 skipped** (`12096.43ms`).
- `npm.cmd --prefix client run build`: **Passed** (`24.83s`, `1740` modules).
- `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered**, zero demo-banner leaks & strict role nav isolation passed.

---

## [0.12.0-alpha] — 2026-12-24

### Added, Changed & Verified — Phase 12: Production Integration Fixes & Secure Bootstrap

- **Secure One-Time Production Bootstrap CLI (`server/src/db/bootstrapAdmin.js`, `npm run db:bootstrap`):**
  - CLI-only (no public setup endpoint); atomically creates the first establishment, default `queue_settings`, department, service, counter (`CLOSED`), and `ADMIN` account inside an explicit `@libsql/client` write transaction.
  - Refuses to run if any `ADMIN` already exists; validates email, IANA timezone, category, and password strength (`10–128` chars, rejects placeholders); supports interactive hidden TTY password prompt or `BOOTSTRAP_*` env vars (never hardcoded or logged).
- **Live Customer Entry UX (`ActiveTokenLookup.jsx`, `CustomerDashboardPage`, `QueueTrackingPage`, `TokenDetailsPage`):**
  - Removed all hardcoded `DEMO_*` tokens and `<DemoNoticeBanner />` from `/customer`, `/customer/track`, and `/customer/token`.
  - Automatically redirects to the live Socket.IO-backed `LiveTokenPage` when `queueless_last_tracking_token` exists in `sessionStorage`; otherwise renders an honest empty state linking to `/register` + manual tracking-link lookup.
- **Staff & Admin Portal Cleanup (`StaffDashboardPage`, `QueueManagementPage`, `AdminDashboardPage`, `EstablishmentManagementPage`):**
  - Replaced signed-out demo fallbacks and stale Phase 2 banners with role-appropriate Sign-in prompts linking to `/login` (with loading state while `useAuth()` resolves), preserving 100% of live authenticated API + Socket.IO workflows.
- **Tests (`tests/server/p12-bootstrap-and-live.test.js`, `tests/client/ssr-smoke.mjs`):**
  - Added automated bootstrap validation, rollback, re-run refusal, no-`/setup`-endpoint, and production-cookie login/QR/logout tests.
  - Added SSR assertions confirming zero routes render `"Demo preview data"` or stale Phase 2/5 notices.

### Verified

- `node --test --test-timeout=15000 tests/server/*.test.js`: **52 passed, 0 failed, 1 skipped** (`13965.88ms`).
- `npm.cmd --prefix client run build`: **Passed** (`12.77s`, `1740` modules; main bundle shrunk `438.00 → 413.93 kB`).
- `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered**, zero demo-banner leaks, strict role nav isolation passed.
- Pending manual step: run `npm.cmd --prefix server run db:bootstrap` once against live Turso with your chosen admin email & password, then execute live authenticated login/QR/WSS verification on Render.

---

## [0.11.0-alpha] — 2026-12-24

### Changed, Added & Verified — Phase 11: Turso / `@libsql/client` Async Database Migration

- **ADR-018 (`@libsql/client` unified database layer):** Installed `@libsql/client` (`server/`, `+10` packages, `0` vulnerabilities) replacing synchronous `node:sqlite` (`DatabaseSync`) across all application modules. Single codebase supports local `file:local.db` and remote Turso (`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`).
- **Unified DB Client & Async Helpers (`server/src/config/env.js`, `server/src/db/client.js`, `.env.example`):**
  - Added `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `DATABASE_URL` (`file:local.db` default in dev), Windows path normalization, URL credential masking (`maskDatabaseUrl`), and fail-fast prod check requiring `TURSO_AUTH_TOKEN` for remote URLs.
  - Added async `execute()`, `get()`, `all()`, `run()` (converting bigint `lastInsertRowid` & `rowsAffected` → `changes`), `executeMultiple()`, `verifyForeignKeys()`, and `runInTransaction()` using explicit `@libsql/client` `transaction('write')` with commit/rollback, transient-conflict retries, and a unified local FIFO `opChain` preventing `TRANSACTION_ACTIVE`/`SQLITE_BUSY` on single-connection local libSQL clients.
- **Full Async Migration:** Migrated `migrate.js`, `seed.js`, all 10 repositories (`health`, `establishment`, `user`, `session`, `qr`, `service`, `token`, `prediction`, `staff`, `admin`), all 5 services (`auth`, `qr`, `queue`, `staffQueue`, `admin`) using transaction-scoped repositories inside every write transaction, all 6 controllers, `middleware/auth.js`, `realtime/socketServer.js`, and `server.js`.
- **Safe Data Transfer Utility (`server/src/db/syncToTurso.js`, `npm run db:sync`):** Dependency-ordered `INSERT OR IGNORE` transfer from local SQLite to Turso/libSQL with row-count and index verification (never overwrites existing data).
- **Tests & Load Test (`tests/server/p11-libsql-migration.test.js`, `tests/server/load-test-tokens.mjs`):** Migrated all existing tests to async `@libsql/client`; added local `file:local.db` persistence/rollback tests, `syncDatabaseData` idempotency/index tests, credential-masking/prod-guard tests, an opt-in live Turso test (skipped cleanly without cloud credentials), and a standalone 50-concurrent token issuance load test.

### Verified

- `node --test --test-timeout=15000 tests/server/*.test.js`: **51/51 passed, 0 failed, 1 skipped** (`8399.38ms`; live Turso test skipped pending `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN`).
- `node tests/server/load-test-tokens.mjs`: **PASS** — 50/50 unique sequential tokens (`LD-001`–`LD-050`) on `file:load-local.db` in **`192ms`**.
- `npm.cmd --prefix client run build`: **Passed** (`13.11s`, `1741` modules).
- `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered**, `extractQrToken` & role nav isolation passed.

---

## [0.10.0-alpha] — 2026-12-24

### Added & Hardened — Phase 10: Production Readiness Tooling

- **Single-Service Production Static Serving (`server/src/app.js`, `env.js`, `securityHeaders.js`, `.env.example`):**
  - Serves built React SPA from `client/dist` (`SERVE_CLIENT=true` default in production) with immutable 1-year caching for `/assets/*` and `no-cache` for `index.html`.
  - SPA fallback strictly skips `/api/*`, `/socket.io/*`, and missing `/assets/*` paths (returning JSON/asset `404` instead of HTML).
  - Applies tailored CSP split: strict `default-src 'none'; frame-ancestors 'none'` on `/api/*` and self-hosted SPA CSP allowing `data:` QR images, `blob:`/`camera=(self)` for `html5-qrcode`, and `ws:`/`wss:` for Socket.IO.
  - Production `APP_PUBLIC_URL` enforces `https://` for non-localhost hosts (explicit `ALLOW_INSECURE_HTTP=true` opt-out for isolated local tests).
- **Online SQLite Backup & Safe Restore CLIs (`server/src/db/backup.js`, `restore.js`, `server/package.json`):**
  - Built on Node.js 24 built-in `node:sqlite` `backup()` API (safe during live WAL-mode writes), normalizes backup snapshots to portable single-file `DELETE` journal mode with zero orphaned `-wal`/`-shm` sidecars, verifies `PRAGMA integrity_check;`, computes SHA-256 checksum, and atomically swaps via temp sibling files.
  - Safe restore refuses missing/corrupt backups, refuses overwriting existing DBs without `--force`, and automatically creates a timestamped `*.pre-restore-*.sqlite` safety copy before swapping.
- **GitHub Actions CI & Reproducible SSR Check (`.github/workflows/ci.yml`, `tests/client/ssr-smoke.mjs`):**
  - Runs on Node.js 24 with least-privilege `contents: read`: installs dependencies (`npm ci`), builds `client/dist`, runs full 48-test server suite (`--test-timeout=15000`), and executes 18-route SSR + role-isolation checks.
- **Tests (`tests/server/p10-production.test.js`):** Fixed WAL sidecar cleanup in `backup.js`/`restore.js`, keep-alive socket draining (`closeAllConnections`) in `p10-production.test.js`, and `/api/v1/health` envelope assertion (`body.data.status`).
- **Deployment Guide (`docs/DEPLOYMENT.md`):** Updated with full production build/startup commands, env contract, HTTPS/proxy setup, SQLite single-writer/persistence rules, backup/retention/restore drill, troubleshooting, CI pipeline, smoke checklist, and rollback procedure.

### Verified

- `node --test --test-timeout=15000 tests/server/*.test.js`: **48/48 passed** (`8275.15ms`).
- `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered cleanly**, `extractQrToken`, and role navigation isolation passed.
- `.github/workflows/ci.yml`: Structural/tab/order check passed (full YAML parsing unavailable locally — no PyYAML installed).
- External live deployment (`PD-006`), on-device mobile HTTPS camera check (`ENV-002`), and Chrome DevTools visual check (`ENV-004`) remain pending.

---

## [0.9.0-alpha] — 2026-12-24

### Security, Fixed & Verified — Phase 9: Testing and Security

- **ADR-017 (`PD-005` / `UA-009`):** Standardized automated testing on Node's built-in `node:test` + `node:assert/strict` with ephemeral `:memory:` SQLite databases and real HTTP + `socket.io-client` servers (zero extra test dependencies).
- **Fixed (`server/src/server.js`):** Completed `emitterProxy` to forward `emitPriorityAlert` and `emitCounterUpdated` alongside `emitTokenMutation` so live priority alerts and counter status broadcasts deliver properly in production topology.
- **Security Hardening (`server/` & `client/`):**
  - Added `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` header for Express JSON API responses.
  - Added secondary IP-level login rate limiter (`authRoutes.js`) to mitigate cross-email credential spraying.
  - Added read rate limiter (`120 req/min/IP`) on `GET /api/v1/public/tokens/:trackingToken`.
  - Bounded password lengths (`<= 128` chars in `authService.js`, `8..128` in `adminService.js`) to prevent `scrypt` DoS, validated email format & IANA timezones (`Intl.DateTimeFormat`), handled duplicate department rename (`409`), and clamped `priority-audit` `limit` (`1..200`).
  - Replaced the sole `dangerouslySetInnerHTML` SVG sink in `AdminQrPostersPage.jsx` with `<img src={qr.data_url} ... />` (0 dangerous DOM sinks across `client/src/`).
- **Added (`tests/server/p9-security-e2e.test.js`):** 5 comprehensive Phase 9 tests covering headers/CSP/HSTS/CSRF/IP-spray/oversized payloads, SQLi/XSS/validation/zero-data analytics/secret-leak audit, full dual-QR → Socket.IO (incl. `counter:updated` & `priority:alert`) → concurrent `Call Next` → staff lifecycle → admin analytics E2E, 20-burst concurrent registrations + read limiter, and idempotency + cross-establishment isolation.

### Verified

- `npm.cmd --prefix server test` (`node:test`): **45/45 passed** (`11041.76ms`).
- `npm.cmd --prefix client run build`: **Passed** (`15.25s`, `1741` modules).
- `verify-phase8.mjs` (SSR): **18/18 routes rendered cleanly**, `extractQrToken`, content assertions, and role navigation isolation passed.
- Static scans: `0` dangerous DOM sinks, `0` hardcoded secret patterns, `0` exact wait-time promises (disclaimers only).
- Manual release checks still required: physical mobile HTTPS camera scanning (`ENV-002`) and visual/browser spot-check (`ENV-004`).

---

## [0.8.0-alpha] — 2026-12-24

### Added — Phase 7 (`P7-03`) & Phase 8: Manual Arrival Override & Operational Staff/Admin Dashboards

- **P7-03 (Manual Arrival Override):** Added `POST /api/v1/staff/tokens/:publicId/verify-arrival` enforcing `STAFF`/`ADMIN` RBAC, single-establishment scoping, mandatory non-empty reason, immutable `token_status_history` audit trail, and duplicate/invalid transition rejection (`409`).
- **Staff Queue Operations (Backend):** Added `server/src/repositories/staffRepository.js`, `server/src/services/staffQueueService.js`, and `server/src/controllers/staffController.js` covering overview, live queue (`is_overdue`), counter status updates (`counter:updated` Socket.IO emit + prediction recalc), atomic `Call Next` (preferring `ARRIVED_VERIFIED`), call specific, start/complete service (records IQR-filtered duration sample), absent (incl. `REQUEUED`), re-queue (respects `max_missed_turns`), missed, cancel, and `STAFF_ASSISTED` walk-in token issuance.
- **Admin CRUD, Settings & Analytics (Backend):** Added `adminRepository.js`, `adminService.js`, `adminController.js`, and `adminRoutes.js` covering Establishment read/update, Departments/Services/Counters CRUD (soft deactivation), Staff management (prevents admin self-lockout; revokes active sessions on deactivation), Queue Settings `GET`/`PUT`, and Analytics (`/summary` with safe `null` zero-states, `/peak-hours`, `/priority-audit`).
- **Frontend Auth, Realtime & Operational Consoles:** Added `AuthProvider`/`useAuth.jsx`, `useStaffRealtime.js`, `LoginPage.jsx` (`/login`), `AdminQrPostersPage.jsx` (`/admin/qr-codes` with `@media print` poster styles), and `AdminSettingsPage.jsx` (`/admin/settings`); connected `StaffDashboardPage`, `QueueManagementPage`, `AdminDashboardPage`, and `EstablishmentManagementPage` to live backend APIs with clear signed-out preview fallbacks; updated `navigationConfig.js`, `apiClient.js`, and `AppRoutes.jsx`.
- **Tests:** Added `tests/server/p7-p8-staff.test.js` and `tests/server/p8-admin.test.js`. Fixed `adminRepository.updateStaff` to return the updated user row by `id` + `establishmentId`.

### Verified

- `npm.cmd --prefix server test` (`node:test`): **40/40 passed** (`4844.29ms`).
- `npm.cmd --prefix client run build`: **Passed** (`9.17s`, `1741` modules).
- `verify-phase8.mjs` (SSR): **18/18 routes rendered cleanly**, `extractQrToken`, content assertions, and role navigation isolation checks passed.
- Real mobile camera HTTPS check (`ENV-002`) and automated Chrome DevTools QA (`ENV-004`) remain manual.

---

## [0.6.0-alpha] — 2026-12-24

### Added — Phase 6: Smart Return-Time Prediction (Complete)

- Added deterministic zero-ML `server/src/services/predictionService.js` & `predictionRepository.js`: IQR + small-sample outlier filtering, weighted rolling median blend, active in-service remaining floor, conservative spread (35/65 bias), zero-counter safe handling, `< 5 min` hysteresis, and deduplicated thresholded `DELAY_ALERT` logic.
- Wired `PATCH /api/v1/public/tokens/:trackingToken/preferences` (buffer clamping without reordering, rate-limited), `POST /api/v1/staff/services/:serviceId/delay`, and `PATCH /api/v1/staff/tokens/:publicId/priority` (mandatory `reason_category` + immutable `priority_audit_logs` + downstream recalculation + `priority:alert` broadcast).
- Added live Travel-Time Buffer editor to `client/src/pages/customer/LiveTokenPage.jsx` and `updateTokenPreferences` in `apiClient.js`.
- Added `tests/server/p6-prediction.test.js` (`36/36` server tests passing).

---

## [0.5.0-alpha] — 2026-12-24

### Added — Phase 5: Real-Time Queue Tracking (Complete)

- Installed `socket.io` (`server/`, `0` vulnerabilities) and `socket.io-client` (`client/`, `0` vulnerabilities).
- Added `server/src/realtime/socketServer.js` with cookie-auth handshake, strictly authorized server-derived rooms (`token:*`, `service:*:public`, `staff:service:*`, `admin:establishment:*`), sanitized public summaries (zero PII/tokens), staff deltas without raw `tracking_token`, and monotonic `seq`/`event_id` metadata.
- Wired post-commit emitters in `queueService.js` and graceful shutdown in `server.js`.
- Added Vite `/socket.io` WS proxy, `realtimeDedupe.js`, lazy `useTokenRealtime.js` (auto REST resync on reconnect/visibility/`online`), `ConnectionStatusBadge.jsx` (`Live` / `Connecting…` / `Reconnecting…` / `Offline`), and wired `LiveTokenPage.jsx`.
- Added `tests/server/p5-realtime.test.js` (`30/30` server tests passing).

---

## [0.4.0-alpha] — 2026-12-24

### Added — Phase 4: Customer Registration & QR Tokens (Complete)

- **P4-01:** Recorded `ADR-016` (`PD-004` resolved); installed `qrcode` (`server/`) and `html5-qrcode` (`client/`), both `0` vulnerabilities.
- **P4-02:** Added `returnWindow.js`, `serviceRepository.js`, `qrRepository.js`, `qrService.js`, `qrController.js`, `qrRoutes.js` — opaque SVG/data URL QR generation (zero PII/numeric IDs), strict shared validator (`REGISTRATION` vs `ARRIVAL_VERIFICATION`), public `GET /api/v1/public/qr/:qrToken`, and Admin QR CRUD/rotate/revoke endpoints.
- **P4-03:** Added `tokenRepository.js`, `queueService.js`, `tokenController.js`, `tokenRoutes.js` — atomic daily token sequences (`BEGIN IMMEDIATE`), `idempotency_key` deduplication, `NORMAL`-only public priority, buffer clamping, private `tracking_token` fetch, and server-validated idempotent `verify-arrival`.
- **P4-04:** Added Vite `/api` proxy, `apiClient.js`, `qrInput.js`, lazy-loaded `QrScanner.jsx` (`html5-qrcode` + camera troubleshooting + manual fallback), and `RegisterPage.jsx` (`/register`, `/register/:qrToken`).
- **P4-05:** Added real server-backed `LiveTokenPage.jsx` (`/customer/token/:trackingToken`, `/customer/track/:trackingToken`) and `VerifyArrivalPage.jsx` (`/verify-arrival/:qrToken`).

### Verified

- `npm.cmd --prefix server test` (`node:test`): **26/26 passed**.
- `npm.cmd --prefix client run build`: **Passed** (`15.24s`, `1703` modules).
- `verify-phase4.mjs` (SSR): **15/15 routes rendered**, `extractQrToken` and role-isolation checks passed.

---

## [0.3.0-alpha] — 2026-12-24

### Added — Phase 3: Backend and Database (Complete)

- **P3-01:** Recorded `ADR-013` (`node:sqlite` `DatabaseSync`), `ADR-014` (`HttpOnly` SQLite cookie sessions + `node:crypto` `scrypt`), and `ADR-015` (single-establishment Staff/Admin scoping in v1). Documented `sessions` table.
- **P3-02:** Express (`^4.21.2`) server foundation, `.env.example`, startup config validation, security headers (`camera=(self)`), strict CORS allowlist, CSRF origin check, request logger, safe JSON error envelope, graceful shutdown, and `GET /api/v1/health`.
- **P3-03:** SQLite `DatabaseSync` adapter (`WAL`, `foreign_keys = ON`, `busy_timeout = 5000`), short `BEGIN IMMEDIATE` transaction helper with rollback, idempotent `001_initial_schema` migration (14 domain tables + `schema_migrations`), parameterized repositories, and live health ping.
- **P3-04:** `scrypt` password hashing with `timingSafeEqual`, `HttpOnly` SQLite cookie sessions (SHA-256 hashed tokens only), expiry pruning, login rate limiting (`429` + `Retry-After`), RBAC & single-establishment scoping middleware, auth routes (`POST /login`, `POST /logout`, `GET /me`), and opt-in idempotent `db/seed.js`.

### Verified

- `npm.cmd --prefix server test` (`node:test`): **19/19 passed** (`3107.09ms`).
- `db:migrate` verified on file-backed SQLite DB; `seedDatabase` verified placeholder rejection + idempotency.
- `npm.cmd --prefix client run build`: **Passed** (`6.44s`).

---

## [0.2.1-alpha] — 2026-12-24

### Changed — Phase 2 Refinement & Completion

- Implemented strict role-based navigation isolation via `client/src/utils/navigationConfig.js` across Customer, Staff, and Admin portals (`Navbar`, `Sidebar`, `DashboardLayout`) with `Escape`-key drawer close support.
- Refined `StaffDashboardPage` to genuinely filter/sort `ARRIVED_VERIFIED` tokens (`EMERGENCY → PRIORITY → NORMAL`), separate `Currently Called / In Service`, and prevent row crowding/overflow across viewports.
- Refined `QueueManagementPage` with mobile card list (`< md`), desktop table (`≥ md`), live token/counter search, filter counts, and honest Phase 6/8 placeholder notice banner.
- Enhanced mobile-first & elderly-friendly Customer UX (`CustomerDashboardPage`, `QueueTrackingPage`, `TokenDetailsPage`, `ReturnWindowDisplay`): larger hero token & estimated return window, plain-language steps, expandable QR help, local-only preview travel-time buffer selector, and clear Phase 7 arrival-scan explanation.
- Replaced Admin's perpetual loading spinner with a Phase 8 Analytics Reports overview card, added status filters to `EstablishmentManagementPage`, and updated `LandingPage` to show all 7 journey steps (`Scan → Get Token → Leave → Track → Return → Verify → Get Served`).
- Updated `AGENTS.md`, `README.md`, `docs/UI_UX_GUIDELINES.md`, `docs/TESTING.md`, `project-management/` docs.

### Verified

- `npm.cmd --prefix client run build` (passed in `6.69s`), HTTP `200` on all 10 routes, SSR + 14 role-isolation assertions + staff sorting assertions passed, static audit clean (`0` TS files, `0` fake API calls).
- Automated Chrome DevTools check remains unavailable (`ENV-004`); post-refinement manual browser re-check recommended.

---

## [0.2.0-alpha] — 2026-12-24

### Added — Phase 2: Frontend Foundation

- Initialized React (JavaScript) frontend in `client/` with Vite (`6.4.6` resolved), React Router (`react-router-dom`), Tailwind CSS v4 (`@tailwindcss/vite`), Lucide React, and npm.
- Added QueueLess design tokens (`@theme`) and accessibility rules (`prefers-reduced-motion`, `tabular-nums`) in `client/src/styles/index.css`.
- Added reusable layout, common, and UI components: `Navbar`, `Sidebar`, `PublicLayout`, `DashboardLayout`, `Button`, `Card`, `CardHeader`, `StatusBadge`, `PriorityBadge`, `PageHeader`, `LoadingState`, `EmptyState`, `StatCard`, `BrandLogo`, `DemoNoticeBanner`, `ReturnWindowDisplay`.
- Added 9 initial page foundations (+ 404 fallback) across Public, Customer, Staff, and Admin portals using clearly marked static preview data (`client/src/services/demoData.js`).
- Recorded `ADR-012` in `docs/TECHNICAL_DECISIONS.md` and updated architecture, UI/UX, testing, and project-management documentation.

### Verified

- `npm.cmd --prefix client install` (0 vulnerabilities), `npm.cmd --prefix client run build` (passed), HTTP `200` checks across all routes on Vite dev server, SSR `renderToString` smoke check across all 10 routes, and static audit (0 TS files, 0 fake API calls).
- Live Chrome visual/console/responsive verification remains pending (`ENV-004`).

---

## [0.1.0-docs] — 2026-12-24

### Added — Phase 1: Project Foundation and Documentation

- Created IDE-agnostic development contract in `AGENTS.md`.
- Created repository entry point `README.md`, `CHANGELOG.md`, and `.gitignore`.
- Created full documentation suite in `docs/`:
  - `PROJECT_OVERVIEW.md`
  - `REQUIREMENTS.md`
  - `SYSTEM_ARCHITECTURE.md`
  - `DATABASE_DESIGN.md`
  - `API_DOCUMENTATION.md`
  - `UI_UX_GUIDELINES.md`
  - `FEATURE_SPECIFICATIONS.md`
  - `TECHNICAL_DECISIONS.md`
  - `TESTING.md`
  - `DEPLOYMENT.md`
- Created project management suite in `project-management/`:
  - `MASTER_PLAN.md`
  - `TASK_TRACKER.md`
  - `DEVELOPMENT_LOG.md`
  - `KNOWN_ISSUES.md`
  - `HANDOFF.md`
- Created empty planned directories: `client/`, `server/`, `tests/`, and `docs/screenshots/`.

### Notes

- No application source code was written.
- No packages or dependencies were installed.
- No automated or manual application tests were performed.
- No deployment actions were started.
