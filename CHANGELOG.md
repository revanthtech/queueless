# Changelog

All notable changes to **QueueLess** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project intends to use [Semantic Versioning](https://semver.org/spec/v2.0.0.html) once code releases begin.

---

## [Unreleased]

### Added — Phase 3 Milestone P3-03: SQLite Schema & Repositories

- Implemented `server/src/db/client.js` (`node:sqlite` `DatabaseSync`, `WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, `BEGIN IMMEDIATE` transaction helper with rollback) and `server/src/db/migrate.js` (14 domain tables + `schema_migrations`, idempotent).
- Added parameterized repositories: `healthRepository.js`, `establishmentRepository.js`, `userRepository.js`, `sessionRepository.js`.
- Wired live SQLite health ping and graceful shutdown DB close in `server/src/server.js`.
- Added automated DB integrity tests in `tests/server/p3-03-database.test.js` (12/12 server tests passing).

### Added — Phase 3 Milestone P3-02: Express Server Foundation

- Scaffolded `server/` (`express@^4.21.2`, 0 vulnerabilities) with `.env.example`, startup config validation (`env.js`), security headers, strict CORS allowlist, CSRF origin check, structured request logging, centralized safe JSON error envelope, graceful shutdown, and `GET /api/v1/health`.
- Added automated `node:test` suite in `tests/server/p3-02-health.test.js` (7/7 passing).

### Added — Phase 3 Milestone P3-01: Architecture Decisions

- Recorded approved backend decisions in `docs/TECHNICAL_DECISIONS.md`: `ADR-013` (`node:sqlite` `DatabaseSync`), `ADR-014` (`HttpOnly` SQLite cookie sessions + `node:crypto` `scrypt`), and `ADR-015` (single-establishment Staff/Admin scoping in v1).
- Documented the `sessions` table (hashed tokens only) in `docs/DATABASE_DESIGN.md` and updated auth contract in `docs/API_DOCUMENTATION.md`.
- Marked `PD-002`, `PD-003`, `UA-002`, `UA-003`, `UA-006`, and `P3-01` resolved/completed.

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
