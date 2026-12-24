# Changelog

All notable changes to **QueueLess** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project intends to use [Semantic Versioning](https://semver.org/spec/v2.0.0.html) once code releases begin.

---

## [Unreleased]

### Added — Phase 4 Milestone P4-04: QR Scanner & Customer Registration Flow

- Added Vite `/api` proxy, `apiClient.js`, `qrInput.js`, lazy-loaded `html5-qrcode` `QrScanner.jsx` (with camera troubleshooting & manual fallback), and `RegisterPage.jsx` (`/register`, `/register/:qrToken`).
- Added `Scan Entry QR` CTA on `LandingPage.jsx` and `formatIsoTimeLocal` helper.

### Added — Phase 4 Milestone P4-03: Atomic Token Issuance & Arrival Verification APIs

- Added `tokenRepository.js`, `queueService.js`, `tokenController.js`, and `tokenRoutes.js` (`POST /api/v1/public/tokens`, `GET /api/v1/public/tokens/:trackingToken`, `POST /api/v1/public/tokens/:trackingToken/verify-arrival`).
- Enforced atomic daily token sequences, idempotency deduplication, `NORMAL`-only public priority, travel-buffer clamping, strict dual-QR & same-establishment validation, and idempotent arrival verification.
- Added `tests/server/p4-03-tokens.test.js` (`26/26` server tests passing).

### Added — Phase 4 Milestone P4-02: QR Generation & Validation APIs

- Added `server/src/utils/returnWindow.js`, `serviceRepository.js`, `qrRepository.js`, `qrService.js` (`qrcode` SVG/data URL rendering of opaque URLs — zero PII/numeric IDs), `qrController.js`, and `qrRoutes.js`.
- Added public `GET /api/v1/public/qr/:qrToken` (validates `REGISTRATION`, returns wait *ranges*) and Admin `GET/POST /api/v1/admin/qr-codes`, `POST /:id/rotate`, `PATCH /:id/revoke`.
- Added `tests/server/p4-02-qr.test.js` (`22/22` server tests passing).

### Added — Phase 4 Milestone P4-01: QR Generation & Scanning Packages

- Recorded `ADR-016` (`PD-004` resolved): `qrcode` (SVG / data URL generation) in `server/` and `html5-qrcode` (mobile camera scanning) in `client/`.
- Installed `qrcode` (`server/`, 0 vulnerabilities) and `html5-qrcode` (`client/`, 0 vulnerabilities).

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
