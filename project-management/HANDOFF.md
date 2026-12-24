# QueueLess — Session Handoff

> Update this file at the end of **every** work session. Any AI coding IDE (Antigravity, Cursor, VS Code, etc.) or human developer must read `AGENTS.md` and this file first to resume seamlessly without chat history.

---

## 1. Current Development Phase
- **Phase 3: Backend and database** — **In Progress** (`P3-01` completed; next: `P3-02`)

---

## 2. Last Completed Task
- **P3-01:** Recorded approved Phase 3 decisions (`ADR-013`: `node:sqlite` `DatabaseSync`; `ADR-014`: `HttpOnly` SQLite cookie sessions + `node:crypto` `scrypt`; `ADR-015`: single-establishment Staff/Admin scoping in v1) across `docs/TECHNICAL_DECISIONS.md`, `docs/DATABASE_DESIGN.md` (added `sessions` table), `docs/API_DOCUMENTATION.md`, `KNOWN_ISSUES.md`, `TASK_TRACKER.md`, `DEVELOPMENT_LOG.md`, and `CHANGELOG.md`.

---

## 3. Current Task
- None active — ready to start **`P3-02`** (Express server foundation, config validation, `.env.example`, `/api/v1/health`).

---

## 4. Pending Tasks
- **`P3-02`:** Initialize `server/` with Express, `.env.example`, `env.js`, security headers/CORS/CSRF foundation, centralized error handler, and `/api/v1/health`.
- **`P3-03`:** Implement `db/client.js`, `db/migrate.js` (14 tables incl. `sessions`), constraints/indexes, transaction helper, and opt-in `db/seed.js`.
- **`P3-04`:** Implement `passwordService`, `authService`, cookie session auth (`login`/`logout`/`me`), login rate limiting, RBAC, establishment scoping, and automated `node:test` suites.
- **Optional Phase 2 visual re-check (`ENV-004`):** Live browser spot-check at `390px`, `768px`, `1280px`.

---

## 5. Known Issues & Remaining Demo Placeholders
- **`ENV-004`:** Automated Chrome browser QA unavailable (`DevToolsActivePort` missing). Automated SSR, HTTP, build, and static checks passed; live visual/click re-check after refinement is recommended.
- **`ENV-005`:** PowerShell execution policy blocks `npm.ps1` — use `npm.cmd`.
- **Intentional Phase 2 demo placeholders (explicitly labeled in UI):**
  - QR camera scanning (`html5-qrcode`) — Phases 4 & 7
  - Saved travel-time buffer updates & Socket.IO live tracking — Phases 5 & 6
  - Staff `Call next`, `Post delay`, counter status toggles, priority elevation — Phase 8
  - Admin establishment CRUD & live analytics charts — Phase 8
- Unresolved decisions (`UA-002` through `UA-012`) remain tracked in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

---

## 6. Files Changed (Phase 2 Refinement)
- Added: `client/src/utils/navigationConfig.js`
- Updated frontend: `client/src/utils/formatters.js`, `client/src/services/demoData.js`, `client/src/components/common/ReturnWindowDisplay.jsx`, `client/src/components/layout/Navbar.jsx`, `client/src/components/layout/Sidebar.jsx`, `client/src/components/layout/DashboardLayout.jsx`, `client/src/components/layout/PublicLayout.jsx`, `client/src/pages/public/LandingPage.jsx`, `client/src/pages/customer/CustomerDashboardPage.jsx`, `client/src/pages/customer/QueueTrackingPage.jsx`, `client/src/pages/customer/TokenDetailsPage.jsx`, `client/src/pages/staff/StaffDashboardPage.jsx`, `client/src/pages/staff/QueueManagementPage.jsx`, `client/src/pages/admin/AdminDashboardPage.jsx`, `client/src/pages/admin/EstablishmentManagementPage.jsx`.
- Updated docs & tracking: `AGENTS.md`, `README.md`, `CHANGELOG.md`, `docs/UI_UX_GUIDELINES.md`, `docs/TESTING.md`, `project-management/TASK_TRACKER.md`, `project-management/DEVELOPMENT_LOG.md`, `project-management/KNOWN_ISSUES.md`, `project-management/HANDOFF.md`.

---

## 7. Tests Performed (Automated — Live Chrome QA Not Run)
- `npm.cmd --prefix client run build` — Passed (`6.69s`, `1669 modules`).
- Vite dev server HTTP probes (`http://localhost:5174`, stopped cleanly) — HTTP `200` on all 10 routes.
- Automated SSR verification (`verify-phase2.mjs`) — Passed `formatMinutesAsTime` checks, all 10 route renders, 14 role-based navigation isolation assertions, Staff verified-arrival priority sorting (`OPD-011` before `OPD-012`) & active grouping, and Admin spinner removal check.
- Recursive static source audit (`32` files in `client/src`) — `0` TS files, `0` `fetch`/`axios` calls, exact/guaranteed wording only appears when describing the no-exact-promises policy.
- **Not executed automatically:** Live Chrome console/click/responsive viewport inspection (`ENV-004`).

---

## 8. Exact Next Action
1. Review the Phase 3 backend evaluation (SQLite driver & auth/hashing recommendations) and confirm choices for **`PD-002`** and **`PD-003`**.
2. Optionally re-verify the refined Phase 2 UI in a browser at mobile/tablet/desktop widths.
3. Begin **Phase 3 (`P3-01` / `P3-02`)** in `server/` after reading `AGENTS.md`, `docs/DATABASE_DESIGN.md`, and `docs/API_DOCUMENTATION.md`.
