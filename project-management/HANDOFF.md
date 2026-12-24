# QueueLess — Session Handoff

> Update this file at the end of **every** work session. Any AI coding IDE (Antigravity, Cursor, VS Code, etc.) or human developer must read `AGENTS.md` and this file first to resume seamlessly without chat history.

---

## 1. Current Development Phase
- **Phase 12: Live Cloud Deployment & Production Integration** — **In Progress** (Render live at `https://queueless-dxq4.onrender.com`, Turso migrated & verified, bootstrap CLI added, all demo fallbacks removed from Customer/Staff/Admin portals; awaiting one-time `db:bootstrap` admin creation by user)

---

## 2. Last Completed Task
- Enforced strict arrival-verification rule before `Call` / `Call Next` across `staffRepository.js`, `staffQueueService.js`, and `QueueManagementPage.jsx` (`409 ARRIVAL_VERIFICATION_REQUIRED` for unverified tokens, `404 QUEUE_EMPTY` when empty, verified priority & emergency order preserved, audited manual override unchanged).
- Previous (`P12-01`–`P12-03`):
  - Verified live Render `/api/v1/health` (`200`, Turso `connected`), auth `401` guards, CSRF `403` mismatch rejection, API `404` JSON isolation, and Socket.IO polling + `wss://` unauthenticated room denials.
  - Added secure one-time CLI `server/src/db/bootstrapAdmin.js` (`npm run db:bootstrap`) — atomic, refuses re-run if any `ADMIN` exists, interactive hidden password prompt or `BOOTSTRAP_*` env vars, zero HTTP setup endpoint.
  - Replaced hardcoded demo pages on `/customer`, `/customer/track`, `/customer/token` with `ActiveTokenLookup.jsx` (auto-redirects to `LiveTokenPage` via `queueless_last_tracking_token` or shows honest QR scan + lookup empty state).
  - Replaced signed-out demo previews on `/staff`, `/staff/queue`, `/admin`, `/admin/establishments` with clean Sign-in prompts (with `LoadingState` during session check).

---

## 3. Current Task
- Waiting for user to run **`npm.cmd --prefix server run db:bootstrap`** once locally (or in Render Shell) using their own real admin email & strong password so the first establishment + `ADMIN` exist in Turso.

---

## 4. Pending Tasks
- **`P12-04` (Blocked on user credentials):** Run `npm.cmd --prefix server run db:bootstrap` against Turso, then verify live Render login (`HttpOnly; Secure; SameSite=Lax`), `/admin/qr-codes` poster generation, customer registration → tracking → arrival verification, and live authenticated `wss://` Socket.IO room updates.
- Real mobile HTTPS camera scan check (`ENV-002`) on Android Chrome & iOS Safari.
- Live visual spot-check (`ENV-004`) and optional `v1.0.0` tag.

---

## 5. Known Issues & Remaining Blockers
- **Empty Turso tables (`establishments=0`, `users=0`):** Expected until user executes `db:bootstrap` with their own chosen admin email & password.
- **`ENV-002`:** Real mobile browser camera scanning (`html5-qrcode`) requires HTTPS on Android Chrome & iOS Safari.
- **`ENV-004`:** Automated Chrome browser QA unavailable (`DevToolsActivePort` missing).
- **`ENV-005`:** PowerShell execution policy blocks `npm.ps1` — use `npm.cmd`.

---

## 6. Files Changed (Phase 12)
- Server: `server/src/db/bootstrapAdmin.js`, `server/package.json`
- Client: `client/src/components/customer/ActiveTokenLookup.jsx`, `client/src/pages/customer/{CustomerDashboardPage,QueueTrackingPage,TokenDetailsPage}.jsx`, `client/src/pages/staff/{StaffDashboardPage,QueueManagementPage}.jsx`, `client/src/pages/admin/{AdminDashboardPage,EstablishmentManagementPage}.jsx`
- Tests: `tests/server/p12-bootstrap-and-live.test.js`, `tests/client/ssr-smoke.mjs`
- Docs: `AGENTS.md`, `README.md`, `CHANGELOG.md`, `docs/{DEPLOYMENT,TESTING}.md`, `project-management/{TASK_TRACKER,DEVELOPMENT_LOG,HANDOFF}.md`

---

## 7. Tests Performed
- `node --test --test-timeout=15000 tests/server/*.test.js` — **53 passed, 0 failed, 1 skipped** (`12096.43ms`), including new arrival-verification enforcement test and updated E2E/lifecycle tests.
- `npm.cmd --prefix client run build` — **Passed** (`24.83s`, `1740` modules).
- `node tests/client/ssr-smoke.mjs` — **18/18 routes rendered**, zero demo-banner leaks, strict role nav isolation passed.

---

## 8. Exact Next Action
1. Once Render finishes auto-deploying this commit, run `npm.cmd --prefix server run db:bootstrap` once against your Turso database (uses `server/.env` automatically; password prompt is hidden).
2. Sign in at `https://queueless-dxq4.onrender.com/login`, create Step 1 & Step 2 QR codes at `/admin/qr-codes`, open a counter at `/staff`, and run an end-to-end scan/verify test on mobile (`ENV-002`).
