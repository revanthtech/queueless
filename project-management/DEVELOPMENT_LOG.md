# QueueLess — Development Log

Chronological record of meaningful project actions. Record only what was **actually** created, changed, or verified.

---

## 2026-12-24 — Customer Audio Alerts Fix & 3× Two-Tone Chime Upgrade

- **Summary:** Diagnosed and fixed silent/quiet customer audio alerts in `LiveTokenPage.jsx`. Replaced the ephemeral `0.08`-gain single sine beep with a persistent reusable `AudioContext` controller (`client/src/utils/turnAlerts.js`) playing a warmer, louder `E5 → A5` two-tone bell chime with subtle harmonics and `DynamicsCompressor` (`peakGain = 0.55`) — repeated **3 times** with short gaps on new `TURN_CALLED` events and **1 time** on the new Socket.IO-independent **`Test sound`** button. Added phone vibration where supported, honest `enabled`/`blocked`/`error`/`unsupported` status reporting, `sessionStorage`-backed call deduplication across `token:updated` + `notification:created` + reconnects + page refreshes, and a **"Got it — heading over"** acknowledgement button on the sticky green `"YOUR TURN NOW"` banner.
- **Files Created / Updated:**
  - Client: `client/src/utils/turnAlerts.js`, `client/src/pages/customer/LiveTokenPage.jsx`
  - Tests: `tests/server/p14-audio-alerts.test.js`
  - Docs: `CHANGELOG.md`, `docs/TESTING.md`, `project-management/DEVELOPMENT_LOG.md`, `project-management/HANDOFF.md`
- **Tests Executed:**
  - `npm.cmd --prefix client run build`: **Passed** (`8.93s`, `1742` modules).
  - `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered**, zero demo-banner leaks & strict role nav isolation passed.
  - `node --test --test-timeout=15000 tests/server/*.test.js`: **63 passed, 0 failed, 1 skipped** (`11377.31ms`).
- **Scope Preserved:** Zero server/queue/arrival-verification/prediction/staff changes.

---

## 2026-12-24 — Customer Token Tracking Redesign & Timezone Departure Guidance

- **Summary:** Redesigned `/customer/track/:trackingToken` and `/customer/token/:trackingToken` (`LiveTokenPage.jsx`) to put queue status and urgent staff calls first: prominent token hero, `Ahead`/`Serving`/`Counters`, 4-step progress bar (`Issued → Verified → Called → Served`), sticky `YOUR TURN NOW — Please proceed to <counter>` alert with optional sound/browser notifications, honest offline banner, collapsible optional travel-buffer controls near the bottom, and establishment-timezone departure guidance showing `HEAD BACK NOW` instead of past times.
- **Files Created / Updated:**
  - Server: `server/src/repositories/tokenRepository.js`, `server/src/services/predictionService.js`, `server/src/services/queueService.js`
  - Client: `client/src/utils/formatters.js`, `client/src/utils/departureGuidance.js`, `client/src/pages/customer/LiveTokenPage.jsx`
  - Tests: `tests/server/p13-customer-ux.test.js`
  - Docs: `CHANGELOG.md`, `docs/TESTING.md`, `project-management/DEVELOPMENT_LOG.md`, `project-management/HANDOFF.md`
- **Tests Executed:**
  - `npm.cmd --prefix client run build`: **Passed** (`8.34s`, `1741` modules).
  - `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered**, zero demo-banner leaks & strict role nav isolation passed.
  - `node --test --test-timeout=15000 tests/server/*.test.js`: **58 passed, 0 failed, 1 skipped** (`11120.17ms`).

---

## 2026-12-24 — Arrival-Verification Enforcement Before Calling

- **Summary:** Enforced strict business rule preventing staff from calling any customer (`Call` or `Call Next`) until arrival is verified (`status = 'ARRIVED_VERIFIED'`) via QR 2 scan or audited manual staff override (mandatory reason).
- **Files Updated:** `server/src/repositories/staffRepository.js`, `server/src/services/staffQueueService.js`, `client/src/pages/staff/QueueManagementPage.jsx`, `tests/server/p7-p8-staff.test.js`, `tests/server/p9-security-e2e.test.js`, `CHANGELOG.md`, `docs/TESTING.md`, `project-management/HANDOFF.md`.
- **Tests Executed:**
  - `node --test --test-timeout=15000 tests/server/*.test.js`: **53 passed, 0 failed, 1 skipped** (`12096.43ms`).
  - `npm.cmd --prefix client run build`: **Passed** (`24.83s`, `1740` modules).
  - `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered**, zero demo-banner leaks & strict role nav isolation passed.

---

## 2026-12-24 — Phase 12: Production Integration Fixes & Secure Bootstrap (`P12-01`–`P12-03`)

- **Summary:** Diagnosed live Render deployment (`https://queueless-dxq4.onrender.com`): backend, Turso, CSRF, and Socket.IO WSS are healthy, while Turso had `0` rows across all 14 domain tables and `/customer*` still rendered Phase 2 mock fixtures. Implemented secure one-time `bootstrapAdmin.js` CLI, replaced `/customer`, `/customer/track`, and `/customer/token` mock pages with live `ActiveTokenLookup` (auto-redirects to `LiveTokenPage` via `sessionStorage` or shows honest QR scan + lookup empty state), and replaced signed-out Staff/Admin demo fallbacks with clean Sign-in prompts.
- **Files Created / Updated:**
  - Server: `server/src/db/bootstrapAdmin.js`, `server/package.json` (`db:bootstrap`)
  - Client: `client/src/components/customer/ActiveTokenLookup.jsx`, `client/src/pages/customer/{CustomerDashboardPage,QueueTrackingPage,TokenDetailsPage}.jsx`, `client/src/pages/staff/{StaffDashboardPage,QueueManagementPage}.jsx`, `client/src/pages/admin/{AdminDashboardPage,EstablishmentManagementPage}.jsx`
  - Tests: `tests/server/p12-bootstrap-and-live.test.js`, `tests/client/ssr-smoke.mjs` (added zero-demo-banner assertions)
- **Tests Executed:**
  - `node --test --test-timeout=15000 tests/server/*.test.js`: **52 passed, 0 failed, 1 skipped** (`13965.88ms`).
  - `npm.cmd --prefix client run build`: **Passed** (`12.77s`, `1740` modules).
  - `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered**, zero demo-banner leaks & role nav isolation passed.
- **Remaining Manual Step:** User runs `npm.cmd --prefix server run db:bootstrap` once with their own admin email & password to populate Turso, then tests live Render `/login`, QR poster generation, customer scan, and authenticated WSS.

---

## 2026-12-24 — Phase 11: Turso / `@libsql/client` Async Database Migration (`P11-01`–`P11-07`)

- **Summary:** Migrated the entire backend from synchronous `node:sqlite` (`DatabaseSync`) to a single unified asynchronous **`@libsql/client`** implementation supporting both local `file:local.db` and remote Turso (`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`), preserving all existing REST/Socket.IO contracts, cookies, scrypt hashing, RBAC, establishment isolation, and prediction math.
- **Package Installed:** `@libsql/client` (`server/`, `+10` packages, `0` vulnerabilities).
- **Files Created / Updated:**
  - Config & DB: `server/src/config/env.js`, `server/src/db/{client,migrate,seed,syncToTurso,backup,restore}.js`, `server/.env.example`, `server/package.json`
  - Repositories (10): `health`, `establishment`, `user`, `session`, `qr`, `service`, `token`, `prediction`, `staff`, `admin`
  - Services (5): `auth`, `qr`, `queue`, `staffQueue`, `admin`
  - Controllers (6), Middleware, Realtime, Server: `health`, `auth`, `qr`, `token`, `staff`, `admin`, `middleware/auth.js`, `realtime/socketServer.js`, `server.js`
  - Tests & Load Test: all 11 suites updated + `tests/server/p11-libsql-migration.test.js` + `tests/server/load-test-tokens.mjs`
- **Issues Caught & Fixed During Verification:**
  - `@libsql/client` single-connection `:memory:` / local clients threw `TRANSACTION_ACTIVE` when concurrent reads ran alongside an open write tx. Fixed via unified FIFO `opChain` serializing local reads & write transactions cleanly while keeping remote Turso reads concurrent.
  - `maskDatabaseUrl('libsql://db.turso.io?authToken=...')` returns `'libsql://db.turso.io'` (no trailing slash). Updated test expectation.
  - `p9-security-e2e.test.js` filtered `queue:snapshot_delta` specifically for `action === 'ARRIVAL_VERIFIED'` to avoid matching Bob's preceding `TOKEN_ISSUED` delta.
- **Tests Executed:**
  - `node --test --test-timeout=15000 tests/server/*.test.js`: **51/51 passed, 0 failed, 1 skipped** (`8399.38ms`; live Turso test skipped pending cloud credentials).
  - `node tests/server/load-test-tokens.mjs`: **PASS** — 50/50 unique tokens (`LD-001`–`LD-050`) in **`192ms`**.
  - `npm.cmd --prefix client run build`: **Passed** (`13.11s`, `1741` modules).
  - `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered**, `extractQrToken` & role nav isolation passed.

---

## 2026-12-24 — Phase 10: Production Readiness Tooling

- **Summary:** Implemented single-service Express static serving of `client/dist` with SPA/API CSP split and strict `/api/*` + `/socket.io/*` + `/assets/*` exclusions, online SQLite backup and safe restore CLIs using Node.js 24 built-in `node:sqlite` `backup()`, GitHub Actions CI workflow (`.github/workflows/ci.yml`), reproducible repo SSR smoke check (`tests/client/ssr-smoke.mjs`), Phase 10 tests (`tests/server/p10-production.test.js`), and comprehensive `docs/DEPLOYMENT.md` runbook.
- **Root-Cause Fixes During Verification:**
  - `backup.js` left `*.tmp-*-wal`/`*-shm` sidecars after read-only `integrity_check` opened a WAL-mode snapshot. Fixed by switching backup temp files to `PRAGMA journal_mode = DELETE;` and adding `cleanupTempArtifacts` in `backup.js`/`restore.js`.
  - `p10-production.test.js` hung on server shutdown after an assertion mismatch (`healthJson.status` vs `healthJson.data.status`) left `undici` keep-alive sockets open. Fixed envelope assertion, drained `fetch()` bodies, and added `closeAllConnections?.()` in cleanup; added `--test-timeout=15000` to `server/package.json`.
- **Files Created / Updated:**
  - Server: `server/src/config/env.js`, `server/src/middleware/securityHeaders.js`, `server/src/app.js`, `server/src/db/{backup,restore}.js`, `server/.env.example`, `server/package.json`
  - CI & Tests: `.github/workflows/ci.yml`, `tests/client/ssr-smoke.mjs`, `tests/server/p10-production.test.js`
  - Docs: `AGENTS.md`, `README.md`, `CHANGELOG.md`, `docs/{DEPLOYMENT,TESTING}.md`, `project-management/{KNOWN_ISSUES,MASTER_PLAN,TASK_TRACKER,DEVELOPMENT_LOG,HANDOFF}.md`
- **Tests Executed:**
  - `node --test --test-timeout=15000 tests/server/*.test.js`: **48/48 passed** (`8275.15ms`).
  - `node tests/client/ssr-smoke.mjs`: **18/18 routes rendered cleanly**, `extractQrToken` & role navigation isolation passed.
  - `.github/workflows/ci.yml`: Structural/tab/order validation passed (PyYAML not installed locally).
- **Pending External Items:** Hosting provider selection (`PD-006`), real mobile HTTPS camera test (`ENV-002`), live Chrome DevTools QA (`ENV-004`).

---

## 2026-12-24 — Phase 9: Testing and Security (`P9-01`–`P9-03`)

- **Summary:** Audited backend auth/session/RBAC/isolation/rate-limit/CSRF/XSS/SQLi/QR security and frontend DOM sinks/copy; fixed a high-severity Socket.IO `emitterProxy` forwarding bug in `server.js`; hardened headers, rate limiters, input validation, and QR poster rendering; added `tests/server/p9-security-e2e.test.js` covering end-to-end, security, concurrency, and isolation scenarios; recorded `ADR-017` (`PD-005`).
- **Files Created / Updated:**
  - Server fixes: `server/src/server.js`, `server/src/middleware/securityHeaders.js`, `server/src/routes/{authRoutes,tokenRoutes}.js`, `server/src/services/{authService,adminService}.js`
  - Client fix: `client/src/pages/admin/AdminQrPostersPage.jsx` (replaced `dangerouslySetInnerHTML` with `<img src={qr.data_url} />`)
  - Tests: `tests/server/p9-security-e2e.test.js`
  - Docs: `AGENTS.md`, `README.md`, `CHANGELOG.md`, `docs/{TECHNICAL_DECISIONS,TESTING}.md`, `project-management/{KNOWN_ISSUES,MASTER_PLAN,TASK_TRACKER,DEVELOPMENT_LOG,HANDOFF}.md`
- **Tests Executed:**
  - `npm.cmd --prefix server test` (`node:test`): **45/45 passed** (`11041.76ms`).
  - `npm.cmd --prefix client run build`: **Passed** (`15.25s`, `1741` modules).
  - `verify-phase8.mjs` (SSR): **18/18 routes rendered cleanly**, `extractQrToken`, content assertions, and role navigation isolation passed.
  - Static scans: `0` dangerous DOM sinks, `0` hardcoded secrets, `0` exact wait-time promises.
- **Not Verified Automatically:** Physical mobile camera scanning over HTTPS (`ENV-002`) and automated Chrome DevTools QA (`ENV-004`).

---

## 2026-12-24 — Phase 7 (`P7-03`) & Phase 8: Manual Arrival Override & Operational Staff/Admin Dashboards

- **Summary:** Completed remaining Phase 7 task (`P7-03`, audited manual staff arrival-verification override) and implemented Phase 8 operational Staff and Admin dashboards connected to live backend APIs, including real-time Staff Socket.IO subscriptions, printable dual-QR posters, queue lifecycle & missed-turn handling, priority audit modal, Admin CRUD, settings, staff account management, and operational analytics.
- **Files Created / Updated:**
  - Backend: `server/src/repositories/{staffRepository,adminRepository}.js`, `server/src/services/{staffQueueService,adminService}.js`, `server/src/controllers/{staffController,adminController}.js`, `server/src/routes/{tokenRoutes,adminRoutes,index}.js`, `server/src/realtime/socketServer.js` (`emitCounterUpdated`), `server/src/app.js`, `server/src/server.js`
  - Frontend: `client/src/hooks/{useAuth.jsx,useStaffRealtime.js}`, `client/src/pages/public/LoginPage.jsx`, `client/src/pages/admin/{AdminQrPostersPage,AdminSettingsPage,AdminDashboardPage,EstablishmentManagementPage}.jsx`, `client/src/pages/staff/{StaffDashboardPage,QueueManagementPage}.jsx`, `client/src/services/apiClient.js`, `client/src/routes/AppRoutes.jsx`, `client/src/utils/navigationConfig.js`, `client/src/styles/index.css`, `client/src/App.jsx`
  - Tests: `tests/server/p7-p8-staff.test.js`, `tests/server/p8-admin.test.js`
- **Bug Fix During Verification:** Fixed `adminRepository.updateStaff` to return the updated user via `findStaffByIdStmt` (`id`, `establishmentId`) instead of picking the first user with an email.
- **Tests Executed:**
  - `npm.cmd --prefix server test`: **40/40 passed** (`4844.29ms`).
  - `npm.cmd --prefix client run build`: **Passed** (`9.17s`, `1741` modules).
  - `verify-phase8.mjs` (SSR): **18/18 routes rendered cleanly**, `extractQrToken`, content assertions, and role navigation isolation checks passed.
- **Not Verified Automatically:** Physical mobile camera scanning over HTTPS (`ENV-002`) and automated Chrome DevTools QA (`ENV-004`).

---

## 2026-12-24 — Phase 6: Smart Return-Time Prediction

- **Summary:** Implemented the deterministic zero-ML return-window prediction engine, outlier filtering, hysteresis stability, deduplicated `DELAY_ALERT` notifications over Socket.IO, live customer travel-time buffer preference updates, and staff delay + audited priority elevation endpoints.
- **Files Created / Updated:**
  - `server/src/repositories/predictionRepository.js`
  - `server/src/services/predictionService.js` (`isDurationSampleOutlier`, `estimateServiceDuration`, `computeInServiceRemainingMinutes`, `computeDynamicReturnWindow`, `shouldUpdateWindow`, `formatDelayShiftMessage`, `shouldEmitDelayAlert`)
  - Updated `server/src/services/queueService.js`, `server/src/controllers/tokenController.js`, `server/src/routes/{tokenRoutes,index}.js`, `server/src/realtime/socketServer.js` (`emitPriorityAlert`), `server/src/server.js`
  - Updated `client/src/services/apiClient.js` (`updateTokenPreferences`) and `client/src/pages/customer/LiveTokenPage.jsx` (live travel-time buffer editor)
  - Added `tests/server/p6-prediction.test.js`
- **Tests Executed:**
  - `npm.cmd --prefix server test`: **36/36 passed** (`4714.67ms`).
  - `npm.cmd --prefix client run build`: **Passed** (`11.41s`, `1736` modules).
  - `verify-phase4.mjs` (SSR): **15/15 routes rendered cleanly** + `extractQrToken` + role-isolation assertions passed.

---

## 2026-12-24 — Phase 5: Real-Time Queue Tracking (Socket.IO)

- **Summary:** Implemented authorized Socket.IO server rooms, monotonic post-commit emitters, client live tracking hook with deduplication and REST resync on reconnect, connection status badges, and real Socket.IO integration tests.
- **Packages Installed:** `socket.io` (`server/`, `+21 packages`, `0` vulnerabilities) and `socket.io-client` (`client/`, `+7 packages`, `0` vulnerabilities).
- **Files Created / Updated:**
  - `server/src/realtime/socketServer.js` (cookie-authenticated handshake, server-derived room joins rejecting client room names/spoofed establishment IDs, sanitized public summary, staff delta without raw `tracking_token`, monotonic `seq`/`event_id`)
  - Updated `server/src/services/queueService.js` (post-commit emitters only) and `server/src/server.js` (emitter proxy + graceful Socket.IO shutdown)
  - `client/vite.config.js` (`/socket.io` WS proxy), `client/src/utils/realtimeDedupe.js`, `client/src/hooks/useTokenRealtime.js`, `client/src/components/common/ConnectionStatusBadge.jsx`, updated `client/src/pages/customer/LiveTokenPage.jsx`
  - Added `tests/server/p5-realtime.test.js`
- **Tests Executed:**
  - `npm.cmd --prefix server test`: **30/30 passed** (`5138.98ms`) including real `socket.io-client` delivery, zero-PII/token leak checks, unauthorized/cross-establishment denials, zero emissions on failed registration, reconnect + REST resync, and `shouldAcceptRealtimeEvent` stale/duplicate rejection.
  - `npm.cmd --prefix client run build`: **Passed** (`16.60s`, `1736` modules; `socket.io-client` lazy-chunked into `esm-D0sFDS_k.js` and `html5-qrcode` into `esm-D8yg_Z1A.js`).
  - `verify-phase4.mjs` (SSR): **15/15 routes rendered cleanly** + `extractQrToken` + role-isolation assertions passed.

---

## 2026-12-24 — Phase 4 Milestone P4-05: Live Digital Token Card & Arrival Verification UI

- **Summary:** Completed Phase 4 with server-backed Customer Digital Token Card (`LiveTokenPage.jsx`) and native-camera Arrival Verification route (`VerifyArrivalPage.jsx`), preserving the Phase 2 demo portals intact.
- **Files Created / Updated:**
  - `client/src/pages/customer/LiveTokenPage.jsx` (`/customer/token/:trackingToken`, `/customer/track/:trackingToken` — fetches authoritative token state, displays range-only return window, copyable private link, manual refresh, notifications, and inline `ARRIVAL_VERIFICATION` QR scanner with strict server approval)
  - `client/src/pages/customer/VerifyArrivalPage.jsx` (`/verify-arrival/:qrToken` — supports direct native phone camera scans, links desk QR to active tracking token on server)
  - Updated `client/src/routes/AppRoutes.jsx`
- **Tests Executed:**
  - `npm.cmd --prefix server test`: **26/26 passed** (`4624.22ms`).
  - `npm.cmd --prefix client run build`: **Passed** (`15.24s`, `1703` modules, `html5-qrcode` lazy-chunked).
  - `verify-phase4.mjs` (SSR): **15/15 routes rendered cleanly** + `extractQrToken` + role-isolation assertions passed.
- **Not Verified Automatically:** Physical mobile camera scanning over HTTPS (`ENV-002`) and automated Chrome DevTools click checks (`ENV-004`).

---

## 2026-12-24 — Phase 4 Milestone P4-04: QR Scanner & Customer Registration UI

- **Summary:** Built the mobile-first `html5-qrcode` scanner component with accessible camera-permission troubleshooting and manual code/URL fallback, Vite `/api` proxy, API client wrapper, and customer `/register` + `/register/:qrToken` flow.
- **Files Created / Updated:**
  - `client/vite.config.js` (added `/api` proxy to `http://localhost:4000`)
  - `client/src/services/apiClient.js`, `client/src/utils/qrInput.js`, `client/src/utils/formatters.js` (`formatIsoTimeLocal`)
  - `client/src/components/common/QrScanner.jsx` (lazy dynamic `import('html5-qrcode')`, clean camera teardown, manual fallback)
  - `client/src/pages/customer/RegisterPage.jsx` (server-validated QR, wait ranges only, travel buffer, idempotency key, duplicate-submit guard)
  - Updated `client/src/routes/AppRoutes.jsx` (`/register`, `/register/:qrToken`) and `client/src/pages/public/LandingPage.jsx` (`Scan Entry QR` CTA)
- **Tests Executed:**
  - `npm.cmd --prefix client run build`: **Passed** (`11.91s`, `1701` modules; `html5-qrcode` lazy-chunked into `esm-D8yg_Z1A.js`).
  - `verify-phase2.mjs`: **All passed** (10 existing routes + 14 role-isolation assertions + staff sorting + admin card check).

---

## 2026-12-24 — Phase 4 Milestone P4-03: Atomic Token Issuance & Arrival Verification APIs

- **Summary:** Implemented atomic daily token numbering (`BEGIN IMMEDIATE` + `daily_token_sequences`), idempotent duplicate prevention (`idempotency_key`), private opaque `tracking_token` lookup, and strict server-side second-QR arrival verification (`POST /api/v1/public/tokens/:trackingToken/verify-arrival`).
- **Files Created / Updated:**
  - `server/src/repositories/tokenRepository.js`
  - `server/src/services/queueService.js` (always forces `NORMAL` priority, clamps travel buffer, rejects cross-establishment/wrong-type/paused/expired/revoked/terminal cases, idempotent arrival re-scan)
  - `server/src/controllers/tokenController.js`, `server/src/routes/tokenRoutes.js` (rate-limited)
  - Wired into `server/src/routes/index.js`, `server/src/app.js`, `server/src/server.js`
  - Added `tests/server/p4-03-tokens.test.js`
- **Tests Executed:**
  - `npm.cmd --prefix server test`: **26/26 passed** (`2772.18ms`) — priority spoofing ignored, buffer clamp, idempotency deduplication, 15 unique atomic tokens, wrong-QR/cross-establishment/paused/expired/terminal rejection, full URL arrival scan, and idempotent re-scan with zero duplicate history rows.

---

## 2026-12-24 — Phase 4 Milestone P4-02: QR Validation, Generation & Admin Lifecycle APIs

- **Summary:** Implemented opaque QR code generation (`qrcode` SVG + PNG data URL), shared server-side QR validator enforcing separation between `REGISTRATION` and `ARRIVAL_VERIFICATION`, public registration QR service listing (estimated wait ranges only), and Admin QR CRUD/rotate/revoke endpoints scoped to the Admin's establishment.
- **Files Created / Updated:**
  - `server/src/utils/returnWindow.js` (range-only return window & timezone `service_date` helpers)
  - `server/src/repositories/serviceRepository.js`, `server/src/repositories/qrRepository.js`
  - `server/src/services/qrService.js`, `server/src/controllers/qrController.js`, `server/src/routes/qrRoutes.js`
  - Wired into `server/src/routes/index.js`, `server/src/app.js`, `server/src/server.js`
  - Added `tests/server/p4-02-qr.test.js`
- **Tests Executed:**
  - `npm.cmd --prefix server test`: **22/22 passed** (`2636.79ms`) — opaque SVG/data URL generation with zero PII/DB IDs, wait range output, wrong-type/unknown/expired/revoked rejection, atomic rotation, Admin RBAC & cross-establishment isolation.

---

## 2026-12-24 — Phase 4 Milestone P4-01: QR Decisions & Package Setup

- **Summary:** Recorded approved QR generation/scanning decision (`ADR-016`, resolving `PD-004` / `UA-004`) and installed `qrcode` in `server/` and `html5-qrcode` in `client/`.
- **Packages Installed:**
  - `server/`: `qrcode` (`+29 packages`, `0 vulnerabilities`)
  - `client/`: `html5-qrcode` (`+1 package`, `0 vulnerabilities`)
- **Docs Updated:** `docs/TECHNICAL_DECISIONS.md` (`ADR-016`), `project-management/KNOWN_ISSUES.md`, `project-management/TASK_TRACKER.md`, `project-management/DEVELOPMENT_LOG.md`, `project-management/HANDOFF.md`, `CHANGELOG.md`.

---

## 2026-12-24 — Phase 3 Milestone P3-04: Authentication, RBAC, Rate Limiting & Seed

- **Summary:** Completed Phase 3 backend authentication, authorization, session security, opt-in dev seeding, and automated test coverage using zero additional npm dependencies.
- **Files Created / Updated:**
  - `server/src/services/passwordService.js` (`node:crypto` `scrypt`, `N=16384, r=8, p=1`, random 16-byte salt, `timingSafeEqual`)
  - `server/src/services/authService.js` (random 32-byte token, SHA-256 `token_hash` stored in SQLite, session expiry + pruning, inactive user/establishment rejection, dummy timing-equalizer check)
  - `server/src/utils/cookies.js` (`HttpOnly`, `SameSite=Lax`, `Secure` in production)
  - `server/src/middleware/rateLimit.js` (sliding-window IP+email limiter returning `429` + `Retry-After`)
  - `server/src/middleware/auth.js` (`attachSession`, `requireAuth`, `requireRole`, `requireEstablishmentScope` enforcing `ADR-015`)
  - `server/src/controllers/authController.js`, `server/src/routes/authRoutes.js` (`POST /login`, `POST /logout`, `GET /me`)
  - Updated `server/src/routes/index.js`, `server/src/app.js`, `server/src/server.js`
  - Added `server/src/db/seed.js` (opt-in idempotent dev seed refusing placeholder passwords and production execution)
  - Added `tests/server/p3-04-auth.test.js`
- **Tests Executed:**
  - `npm.cmd --prefix server test`: **19/19 passed** (`3107.09ms`) covering health, security headers, CORS, CSRF, JSON/error hygiene, migrations/constraints/transactions/cascade, `scrypt` hashing, full cookie session lifecycle, hashed DB storage, expiry pruning, generic `401` responses, login rate limiting `429`, RBAC & single-establishment scoping (`401`/`403`), and production `Secure` cookie flag.
  - Seed script check: verified placeholder password rejection and idempotency (2 unique users, single establishment).
  - `npm.cmd --prefix client run build`: **Passed** (`6.44s`) — frontend remains green.

---

## 2026-12-24 — Phase 3 Milestone P3-03: SQLite Schema, Transactions & Repositories

- **Summary:** Implemented the built-in `node:sqlite` (`DatabaseSync`) adapter, idempotent schema migrations matching all 14 domain tables (+ `schema_migrations`), short `BEGIN IMMEDIATE` transaction helper with clean rollback, parameterized repositories, live SQLite connectivity check in `/api/v1/health`, and DB integrity tests.
- **Files Created / Updated:**
  - `server/src/db/client.js` (`PRAGMA foreign_keys = ON`, `busy_timeout = 5000`, `journal_mode = WAL` for file DBs, `runInTransaction` with rollback safety)
  - `server/src/db/migrate.js` (idempotent `001_initial_schema` with all tables, CHECKs, UNIQUE indexes, and foreign keys)
  - `server/src/repositories/`: `healthRepository.js`, `establishmentRepository.js`, `userRepository.js`, `sessionRepository.js`
  - Updated `server/src/server.js` (opens DB, runs migrations, wires live `checkDb`, closes DB on shutdown)
  - Added `tests/server/p3-03-database.test.js`
- **Tests Executed:**
  - `npm.cmd --prefix server test`: **12/12 passed** (`1993.97ms`) — table completeness & idempotency, FK enforcement, CHECK constraints (`role`, `qr_type`), transaction commit & rollback, unique daily sequence & single establishment `queue_settings` default, session cascade deletion.
  - `npm.cmd --prefix server run db:migrate`: Applied `001_initial_schema` cleanly on file-backed SQLite DB (temp `server/data` removed afterward).

---

## 2026-12-24 — Phase 3 Milestone P3-02: Express Server Foundation & Health

- **Summary:** Scaffolded `server/` with Express (`^4.21.2`, 0 vulnerabilities), zero-dependency `.env` loader & validation (`env.js`), security headers (`Permissions-Policy` preserves `camera=(self)`), strict CORS allowlist, CSRF `Origin`/`Referer` validation, structured request logger (excluding headers/cookies/bodies), centralized JSON error envelope, graceful shutdown, and `GET /api/v1/health`.
- **Files Created:**
  - `server/package.json`, `server/package-lock.json`, `server/.env.example`
  - `server/src/server.js`, `server/src/app.js`, `server/src/config/env.js`, `server/src/utils/AppError.js`
  - `server/src/middleware/`: `securityHeaders.js`, `cors.js`, `csrfOriginCheck.js`, `requestLogger.js`, `errorHandler.js`
  - `server/src/controllers/healthController.js`, `server/src/routes/healthRoutes.js`, `server/src/routes/index.js`
  - `tests/server/p3-02-health.test.js`
- **Tests Executed:**
  - `npm.cmd --prefix server test` (`node:test`): **7/7 passed** (`966.69ms`) — health `200`/`503`, security headers, `404` envelope, strict CORS allow/deny, CSRF origin mismatch & missing origin with cookie in production, malformed JSON `400`, safe `500` error masking, production `CLIENT_ORIGIN` fail-fast validation.
  - `npm.cmd --prefix client run build`: **Passed** (`5.54s`) — frontend remains intact.

---

## 2026-12-24 — Phase 3 Milestone P3-01: Backend Architecture Decisions

- **Summary:** Recorded approved Phase 3 architectural decisions before writing any `server/` code.
- **Decisions Recorded:**
  - `ADR-013` (`PD-002` resolved): Built-in Node.js `node:sqlite` (`DatabaseSync`) wrapped behind repository modules.
  - `ADR-014` (`PD-003` resolved): `HttpOnly`, `SameSite=Lax` SQLite-backed cookie sessions (SHA-256 hashed tokens) + built-in `node:crypto` `scrypt` password hashing with `timingSafeEqual`, login rate limiting, session expiry, and CSRF origin checks.
  - `ADR-015` (`UA-006` resolved): Single-establishment scoping for Staff/Admin in v1 while retaining `establishment_id` throughout the schema.
- **Docs Updated:** `docs/TECHNICAL_DECISIONS.md`, `docs/DATABASE_DESIGN.md` (added `sessions` table §4.14), `docs/API_DOCUMENTATION.md`, `project-management/KNOWN_ISSUES.md`, `project-management/TASK_TRACKER.md`, `project-management/DEVELOPMENT_LOG.md`, `project-management/HANDOFF.md`, `CHANGELOG.md`.
- **Verification:** Documentation diff reviewed cleanly; no application code modified in `P3-01`.

---

## 2026-12-24 — Phase 2 Refinement & Completion

- **Summary:** Completed engineering, UX, responsive, and interaction refinements following manual browser review of Phase 2.
- **Key Refinements Implemented:**
  - **Role-Based Navigation (`navigationConfig.js`, `Navbar.jsx`, `Sidebar.jsx`, `DashboardLayout.jsx`):** Isolated Customer, Staff, and Admin sidebars/headers so each role sees only relevant workspace navigation plus concise Public Home / Help links. Added `Escape`-key close support for mobile menu and slide-over drawer.
  - **Staff Dashboard & Queue Management (`StaffDashboardPage.jsx`, `QueueManagementPage.jsx`):** Fixed `Next Verified Arrivals` bug (previously sliced first 4 mixed-status rows) to genuinely filter `ARRIVED_VERIFIED` tokens sorted `EMERGENCY → PRIORITY → NORMAL`, separated `Currently Called / In Service`, improved responsive wrapping on Assigned Counters, added mobile card layout below `md:` + desktop table from `md:` up, added live token/counter search + count badges on filter pills, and wired honest dismissible placeholder notices for Phase 6/8 actions (`Post delay`, `Call next`).
  - **Customer Mobile-First & Elderly-Friendly UX (`CustomerDashboardPage.jsx`, `QueueTrackingPage.jsx`, `TokenDetailsPage.jsx`, `ReturnWindowDisplay.jsx`, `formatters.js`):** Enlarged hero token code & estimated return window, added plain-language *"What to do next"* guidance and expandable dual-QR help, upgraded primary touch targets (`min-h-11` / `min-h-12`), added a clearly labeled local-only preview travel-time buffer selector (`5–30 min · Not saved`), and added clear Phase 7 explanation panel on *I'm back — Verify Arrival*.
  - **Admin & Public Polish (`AdminDashboardPage.jsx`, `EstablishmentManagementPage.jsx`, `LandingPage.jsx`):** Replaced Admin's perpetual loading spinner with a crisp Phase 8 Analytics Reports overview card, added working status filters + placeholder notice to Establishments, and aligned Landing Page flow to all 7 exact journey steps (`Scan → Get Token → Leave → Track → Return → Verify → Get Served`).
- **Automated Checks Executed:**
  - `npm.cmd --prefix client run build`: Passed (`6.69s`, `1669 modules`, `dist/assets/index-Co_SzAxI.css 39.13 kB`, `dist/assets/index-CvhJPfC5.js 359.68 kB`).
  - HTTP probes on temporary Vite dev server (`http://localhost:5174`, stopped cleanly): HTTP `200` on all 10 routes.
  - Automated SSR verification script: Passed `formatMinutesAsTime` checks, all 10 route renders, 14 role-based navigation isolation assertions, Staff verified-arrival priority sorting & active grouping, and Admin spinner-removal check.
  - Static audit (`32` files in `client/src`): `0` TS files, `0` `fetch`/`axios` calls, exact/guaranteed wording appears only when describing QueueLess's no-exact-promises rule.
- **Not Executed Automatically:** Live Chrome DevTools visual/responsive/click check (`DevToolsActivePort` absent, `ENV-004`). Post-refinement visual spot-check at `390px`/`768px`/`1280px` is recommended.
- **Git / Phase 3:** Committed Phase 2 checkpoint (hash reported in completion summary) and prepared Phase 3 technical evaluation (SQLite driver & auth approach) without starting Phase 3 code.

---

## 2026-12-24 — Phase 2: Frontend Foundation

- **Summary:** Initialized the React + JavaScript frontend inside `client/` using Vite, React Router, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide React, and npm.
- **Decisions Recorded:** Added `ADR-012` in `docs/TECHNICAL_DECISIONS.md` and marked `PD-001` / `UA-001` resolved.
- **Frontend Structure Created (`client/`):**
  - Config & entry: `package.json`, `package-lock.json`, `vite.config.js`, `index.html`, `public/favicon.svg`, `src/main.jsx`, `src/App.jsx`, `src/styles/index.css`, empty `src/assets/`
  - Routing & hooks: `src/routes/AppRoutes.jsx`, `src/hooks/useDocumentTitle.js`
  - Utilities & preview data: `src/utils/formatters.js`, `src/utils/statusConfig.js`, `src/services/demoData.js` (static preview fixtures only; zero API calls)
  - Common & layout components: `BrandLogo`, `DemoNoticeBanner`, `ReturnWindowDisplay`, `Navbar`, `Sidebar`, `PublicLayout`, `DashboardLayout`
  - UI components: `Button`, `Card` (`CardHeader`), `StatusBadge` (`PriorityBadge`), `PageHeader`, `LoadingState`, `EmptyState`, `StatCard`
  - Pages (9 + 404): `LandingPage`, `HowItWorksPage`, `CustomerDashboardPage`, `QueueTrackingPage`, `TokenDetailsPage`, `StaffDashboardPage`, `QueueManagementPage`, `AdminDashboardPage`, `EstablishmentManagementPage`, `NotFoundPage`
- **Tests / Verifications Actually Executed:**
  - `npm.cmd --prefix client install`: succeeded (`added 84 packages, audited 91 packages, found 0 vulnerabilities`).
  - `npm.cmd --prefix client run build`: succeeded (`1669 modules transformed`, `dist/index.html 0.68 kB`, `dist/assets/index-BtQQ8LiX.css 34.90 kB`, `dist/assets/index-CfMp283T.js 342.04 kB`, `11.46s`).
  - Dev server HTTP probes (`http://localhost:5173`): all 10 routes + `/favicon.svg` + `/src/main.jsx` + `/src/styles/index.css` returned HTTP `200`.
  - Vite SSR `renderToString` smoke check: all 10 routes rendered cleanly with zero runtime exceptions.
  - Recursive static audit of `client/src` (31 files): 0 TypeScript files, 0 `fetch`/`axios` calls, exact/guaranteed phrases appear only when describing QueueLess's no-exact-promises rule.
- **Not Verified Automatically:**
  - Live Chrome visual inspection, browser console check, interactive click testing, and viewport screenshot inspection could not run because Chrome remote debugging (`DevToolsActivePort`) was unavailable (`ENV-004`).
- **Explicitly NOT Done (Per Phase 2 Rules):**
  - No backend/server/database code modified (`server/` and `tests/` remain empty).
  - No authentication, fake API calls, or Socket.IO integrations implemented.
  - `.gitignore` was preserved untouched.

---

## 2026-12-24 — Phase 1: Project Foundation and Documentation

- **Summary:** Established the complete, IDE-agnostic project foundation and documentation suite for QueueLess.
- **Directories Created:**
  - `docs/` and `docs/screenshots/` (empty)
  - `project-management/`
  - `client/` (empty)
  - `server/` (empty)
  - `tests/` (empty)
- **Root Files Created:**
  - `AGENTS.md`
  - `README.md`
  - `CHANGELOG.md`
  - `.gitignore`
- **Documentation Files Created (`docs/`):**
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
- **Project Management Files Created (`project-management/`):**
  - `MASTER_PLAN.md`
  - `TASK_TRACKER.md`
  - `DEVELOPMENT_LOG.md`
  - `KNOWN_ISSUES.md`
  - `HANDOFF.md`
- **Key Decisions Recorded:**
  - Locked approved stack in `AGENTS.md` and `docs/TECHNICAL_DECISIONS.md`.
  - Formalized dual-QR verification model (`REGISTRATION` vs `ARRIVAL_VERIFICATION`).
  - Enforced domain rule: never promise exact waiting times; always use estimated return windows.
  - Logged pending technical choices (`PD-001` through `PD-006`) for future phase approvals.
- **Explicitly NOT Done (Per Phase 1 Rules):**
  - No application source code created.
  - No npm packages installed.
  - No automated or manual application tests executed.
  - No deployment initiated.
  - No Git commit created (left ready for user review & commit).
