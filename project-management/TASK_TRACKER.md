# QueueLess — Task Tracker

> **Allowed Status Values (Strict):** `Not Started` · `In Progress` · `Completed` · `Blocked`
> Only mark a task `Completed` after deliverables are created and verified. Never claim unimplemented features are done or tested.

---

## Phase 1: Project Foundation and Documentation

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P1-01 | Create permanent directory skeleton (`docs/screenshots/`, `client/`, `server/`, `tests/`, `project-management/`) | Structure | Completed | None | Empty folders kept intentionally empty |
| P1-02 | Create comprehensive IDE-agnostic `AGENTS.md` | Governance | Completed | None | Strict rules & reading order |
| P1-03 | Create `README.md`, `CHANGELOG.md`, and `.gitignore` | Root | Completed | None | Blocks `.env`, SQLite DBs, `node_modules` |
| P1-04 | Author `docs/PROJECT_OVERVIEW.md` and `docs/REQUIREMENTS.md` | Docs | Completed | None | All workflows, roles, FR/NFRs |
| P1-05 | Author `docs/SYSTEM_ARCHITECTURE.md` and `docs/DATABASE_DESIGN.md` | Docs | Completed | None | Includes Mermaid diagrams & SQLite schema |
| P1-06 | Author `docs/API_DOCUMENTATION.md` and `docs/UI_UX_GUIDELINES.md` | Docs | Completed | None | REST + Socket.IO contracts & design system |
| P1-07 | Author `docs/FEATURE_SPECIFICATIONS.md` and `docs/TECHNICAL_DECISIONS.md` | Docs | Completed | None | All 12 unique features & ADRs + pending decisions |
| P1-08 | Author `docs/TESTING.md` and `docs/DEPLOYMENT.md` | Docs | Completed | None | Test plan & deployment/env contract |
| P1-09 | Author `project-management/` files (`MASTER_PLAN.md`, `TASK_TRACKER.md`, `DEVELOPMENT_LOG.md`, `KNOWN_ISSUES.md`, `HANDOFF.md`) | PM | Completed | P1-01–P1-08 | Ready for cross-IDE handoff |
| P1-10 | Verify complete file tree, documentation consistency, and Git readiness | Verification | Completed | P1-01–P1-09 | Structure & `git status` verified; no code/packages/tests |

---

## Phase 2: Frontend Foundation and UI

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P2-01 | Confirm frontend build tooling (PD-001) with user | Decision | Completed | Phase 1 | Approved (`ADR-012`): Vite, React Router, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide React, npm |
| P2-02 | Initialize React + JavaScript + Tailwind CSS in `client/` | Frontend | Completed | P2-01 | Installed 84 packages (0 vulnerabilities); `npm run build` passed |
| P2-03 | Build shared accessible UI components & window formatting utilities | Frontend | Completed | P2-02 | Range-only `ReturnWindowDisplay`, `StatusBadge`, `Navbar`, `Sidebar`, `DashboardLayout`, etc. |
| P2-04 | Build static/mock Customer, Staff, and Admin layout shells | Frontend | Completed | P2-03 | All 9 pages + 404 route built & SSR-smoke-tested |
| P2-05 | Phase 2 review & refinement (role-based nav, staff sorting/cards, customer accessibility, honest placeholders) | Refinement | Completed | P2-04 | Build, HTTP, SSR & 14 role-isolation assertions passed; post-refinement manual browser re-check noted (`ENV-004`) |

---

## Phase 3: Backend and Database

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P3-01 | Confirm SQLite driver (PD-002) and auth/hashing strategy (PD-003) | Decision | Completed | Phase 1 | Approved `ADR-013` (`node:sqlite`), `ADR-014` (`HttpOnly` sessions + `scrypt`), `ADR-015` (single-establishment v1 scoping) |
| P3-02 | Initialize Express server, config validation, `.env.example`, and `/api/v1/health` | Backend | Completed | P3-01 | `express@^4.21.2` installed (0 vulnerabilities); 7/7 `node:test` checks passed |
| P3-03 | Implement SQLite schema initialization, PRAGMAs, and repository layer | Database | Completed | P3-02 | `node:sqlite` `DatabaseSync`, 14 domain tables + `schema_migrations`, 4 repositories, live health ping, 12/12 tests passed |
| P3-04 | Implement Staff/Admin authentication, RBAC, and establishment scoping | Security | Completed | P3-03 | `scrypt` hashing, `HttpOnly` SQLite sessions, login rate limit, CSRF origin check, RBAC, single-establishment scope, opt-in `db/seed.js`; 19/19 server tests passed |

---

## Phase 4: Customer Registration and QR Tokens

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P4-01 | Confirm QR code generation approach (PD-004) | Decision | Completed | Phase 3 | Approved `ADR-016`: `qrcode` (SVG/data URL) in `server/` + `html5-qrcode` in `client/` (both 0 vulnerabilities) |
| P4-02 | Implement `REGISTRATION` QR validation & service listing API | Backend | Completed | P3-03 | `qrcode` SVG/data URL gen, opaque URLs, Admin QR lifecycle (`POST`/`GET`/`rotate`/`revoke`), public `GET /api/v1/public/qr/:qrToken`, 22/22 server tests passing |
| P4-03 | Implement atomic daily token sequence & idempotent token issuance API | Backend | Completed | P4-02 | `BEGIN IMMEDIATE` sequence, `idempotency_key` dedupe, private tracking fetch, server-validated `verify-arrival`, 26/26 server tests passing |
| P4-04 | Build `html5-qrcode` registration scanner, fallbacks & service selection UI | Frontend | Completed | P2-04, P4-02 | Dynamic `html5-qrcode` chunk, manual fallback, `/register` + `/register/:qrToken`, Vite `/api` proxy; build & SSR regression passed |
| P4-05 | Build Customer Digital Token Card view | Frontend | Completed | P4-03, P4-04 | Real server-backed `LiveTokenPage` (`/customer/token/:trackingToken` & `/customer/track/:trackingToken`) + native-camera `VerifyArrivalPage` (`/verify-arrival/:qrToken`); 26/26 server tests, build & 15/15 SSR routes passed |

---

## Phase 5: Live Queue Tracking

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P5-01 | Configure Socket.IO server with room authorization & post-commit emitters | Realtime | Completed | P4-03 | `socket.io` server, server-derived rooms (`token:*`, `service:*:public`, `staff:service:*`, `admin:establishment:*`), monotonic `seq`/`event_id`, post-commit emits; `30/30` tests passed |
| P5-02 | Integrate Socket.IO client, connection badges & REST resync on reconnect | Frontend | Completed | P4-05, P5-01 | Lazy `socket.io-client`, `useTokenRealtime`, `realtimeDedupe`, `ConnectionStatusBadge`, Vite `/socket.io` WS proxy; build & SSR passed |

---

## Phase 6: Smart Return-Time Prediction

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P6-01 | Implement duration sample recording & outlier filtering | Backend | Completed | P5-01 | `predictionService.js` + `predictionRepository.js`; IQR & sanity bounds filter invalid/extreme samples |
| P6-02 | Implement dynamic return-window engine & zero-counter handling | Backend | Completed | P6-01 | Conservative 35/65 spread, in-service remaining floor, `< 5 min` hysteresis, null window when 0 counters |
| P6-03 | Implement `travel_time_buffer_minutes` update & return-prompt cue | Full-stack | Completed | P6-02 | `PATCH /api/v1/public/tokens/:trackingToken/preferences` + `LiveTokenPage` live editor |
| P6-04 | Implement automated & staff-triggered `DELAY_ALERT` notifications | Full-stack | Completed | P6-02 | `POST /api/v1/staff/services/:serviceId/delay`, `PATCH /api/v1/staff/tokens/:publicId/priority` + `priority_audit_logs`, deduped `DELAY_ALERT` via Socket.IO; `36/36` tests passed |

---

## Phase 7: Physical Return Verification

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P7-01 | Implement `ARRIVAL_VERIFICATION` QR endpoint with strict checks | Backend | Completed | P5-01 | Completed in Phase 4 (`queueService.verifyArrival`); same establishment + valid status + idempotent rescan |
| P7-02 | Implement Customer second-QR scanner flow from tracking page | Frontend | Completed | P7-01 | Completed in Phase 4 (`LiveTokenPage` + `VerifyArrivalPage`); real mobile HTTPS check tracked under `ENV-002` |
| P7-03 | Implement audited manual staff arrival-verification override | Full-stack | Completed | P7-01 | `POST /api/v1/staff/tokens/:publicId/verify-arrival` + Staff console modal; requires reason + immutable history log |

---

## Phase 8: Staff and Admin Dashboards

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P8-01 | Build Staff live queue console, counter status controls & walk-in assist | Full-stack | Completed | P7-03 | Live `StaffDashboardPage` + `QueueManagementPage`, `useStaffRealtime`, atomic Call Next, walk-in assist |
| P8-02 | Implement absence grace highlight, missed-turn policies & re-queue actions | Full-stack | Completed | P8-01 | `is_overdue` flag, absent (incl. `REQUEUED`), requeue offset, `max_missed_turns`, missed, cancel |
| P8-03 | Implement emergency/priority elevation with mandatory reason & audit log | Full-stack | Completed | P8-01 | Integrated modal wired to Phase 6 `PATCH /staff/tokens/:publicId/priority` + `priority_audit_logs` |
| P8-04 | Build Admin CRUD (establishments, departments, services, counters, staff, settings) | Full-stack | Completed | P3-04 | `adminRepository`/`Service`/`Controller`/`Routes`, `EstablishmentManagementPage`, `AdminSettingsPage` (soft deactivation + session revocation) |
| P8-05 | Build Admin QR code lifecycle management & print-ready poster view | Full-stack | Completed | P4-01, P8-04 | `AdminQrPostersPage` (`/admin/qr-codes`) with create/rotate/revoke & `@media print` dual-QR posters |
| P8-06 | Build Admin analytics dashboard & priority audit viewer | Full-stack | Completed | P6-02, P8-03, P8-04 | `AdminDashboardPage` wired to `/analytics/summary`, `/peak-hours`, `/priority-audit` (`null` zero-states) |

---

## Phase 9: Testing and Security

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P9-01 | Confirm automated test runner(s) (PD-005) | Decision | Completed | Phase 8 | Resolved (`ADR-017`): built-in `node:test` + `node:assert/strict` + Vite SSR smoke checks (zero extra deps) |
| P9-02 | Implement unit, integration, concurrency & RBAC tests in `tests/` | Testing | Completed | P9-01 | Added `tests/server/p9-security-e2e.test.js`; `45/45` server tests passing (security, E2E, 20-burst concurrency, isolation) |
| P9-03 | Execute security hardening, accessibility pass & real-device QR checks | QA | Completed | P9-02 | Fixed `emitterProxy`, CSP, IP login spray/read limiters, password/timezone/email/limit guards, removed `dangerouslySetInnerHTML`; `ENV-002` HTTPS device scan & `ENV-004` browser QA noted as manual release checks |

---

## Phase 10: Deployment and Final Documentation

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P10-01 | Confirm hosting provider with persistent disk & HTTPS (PD-006) | Decision | Blocked | Phase 9 | Awaiting user selection of external host with persistent SQLite disk + HTTPS/WSS |
| P10-02 | Deploy production build, configure env vars & test backups/restore | DevOps | In Progress | P10-01 | Local production tooling completed: `client/dist` static serving, SPA/API CSP, online `node:sqlite` backup/restore CLIs, CI workflow, `48/48` tests passing; awaiting live host |
| P10-03 | Finalize documentation, screenshots, `CHANGELOG.md` & release tag | Docs | In Progress | P10-02 | `docs/DEPLOYMENT.md`, `TESTING.md`, `CHANGELOG.md`, `HANDOFF.md` updated; live screenshots & `v1.0.0` tag follow Phase 12 cloud deploy |

---

## Phase 11: Turso Database Migration (`@libsql/client`)

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P11-01 | Install `@libsql/client` & create unified local/Turso DB config/client | Backend | Completed | Phase 10 | `ADR-018`; supports `file:local.db` & `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN` (`0` vulnerabilities) |
| P11-02 | Build async DB helpers (`execute`, `get`, `all`, `run`, tx mutex & retries) | Backend | Completed | P11-01 | Unified local FIFO `opChain` prevents `TRANSACTION_ACTIVE`/`SQLITE_BUSY`; explicit `transaction('write')` |
| P11-03 | Migrate all repositories, services, controllers, middleware & Socket.IO to async | Full-stack | Completed | P11-02 | 10 repos, 5 services, 6 controllers, `auth.js`, `socketServer.js`, `server.js` migrated |
| P11-04 | Enforce explicit write-transaction atomicity across queue/auth/QR mutations | Reliability | Completed | P11-03 | Transaction-scoped repos inside `runInTransaction`; rollback verified |
| P11-05 | Port migrations, seed & add safe `db:sync` local-to-Turso transfer utility | Database | Completed | P11-02 | `syncToTurso.js` uses dependency-ordered `INSERT OR IGNORE` + row count & index verification |
| P11-06 | Update all test suites, add Phase 11 tests & 50-concurrent load test | Testing | Completed | P11-03–P11-05 | `51/51` passed, `0` failed, `1` live Turso test skipped (no cloud creds); load test `50/50` in `192ms` |
| P11-07 | Update `.env.example`, docs & handoff files for local + Turso | Docs | Completed | P11-06 | Live Turso migration `001_initial_schema` applied & verified (`15` tables, `14` indexes, `foreign_keys=1`) |

---

## Phase 12: Live Cloud Deployment & Production Integration

| ID | Task | Area | Status | Dependencies | Notes |
| --- | --- | --- | --- | --- | --- |
| P12-01 | Deploy single-service app on Render + connect live Turso DB | DevOps | Completed | P11-07 | Live at `https://queueless-dxq4.onrender.com`; `/api/v1/health` `200`, CSRF `403`, WSS verified |
| P12-02 | Add secure one-time `db:bootstrap` CLI (`bootstrapAdmin.js`) | Security | Completed | P12-01 | Atomic, refuses re-run if `ADMIN` exists, hidden TTY password prompt, no HTTP `/setup` route |
| P12-03 | Remove all demo fallbacks from `/customer*`, `/staff*`, `/admin*` | Frontend | Completed | P12-01 | `ActiveTokenLookup` redirects to live token or honest empty state; Staff/Admin show Sign-in prompts |
| P12-04 | Run `db:bootstrap` on Turso & verify live Render auth/QR/WSS flow | QA | Blocked | P12-02 | User must run `npm.cmd --prefix server run db:bootstrap` with chosen admin email & strong password |
