# QueueLess — Session Handoff

> Update this file at the end of **every** work session. Any AI coding IDE (Antigravity, Cursor, VS Code, etc.) or human developer must read `AGENTS.md` and this file first to resume seamlessly without chat history.

---

## 1. Current Development Phase
- **Phase 12: Live Cloud Deployment & Production Integration** — **In Progress** (Render live at `https://queueless-dxq4.onrender.com`, Turso migrated & verified, bootstrap CLI added, all demo fallbacks removed from Customer/Staff/Admin portals; awaiting one-time `db:bootstrap` admin creation by user)

---

## 2. Last Completed Task
- Redesigned customer token tracking (`LiveTokenPage.jsx`, `departureGuidance.js`, `formatters.js`, `tokenRepository.js`, `predictionService.js`, `queueService.js`) with a mobile-first queue hero, 4-step progress indicator, sticky `YOUR TURN NOW` staff-call alert (with optional chime/browser Notification opt-in and clean cancellation/completion/absent/missed handling), honest offline notice, collapsible travel-buffer preference, and establishment IANA timezone departure guidance showing `HEAD BACK NOW` instead of past times. Verified with `tests/server/p13-customer-ux.test.js`.
- Previous: Enforced strict arrival-verification rule before `Call` / `Call Next` (`409 ARRIVAL_VERIFICATION_REQUIRED` for unverified tokens, `404 QUEUE_EMPTY` when empty, verified priority & emergency order preserved, audited manual override unchanged).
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

## 6. Files Changed (Latest)
- Server: `server/src/repositories/tokenRepository.js`, `server/src/services/predictionService.js`, `server/src/services/queueService.js`
- Client: `client/src/utils/formatters.js`, `client/src/utils/departureGuidance.js`, `client/src/pages/customer/LiveTokenPage.jsx`
- Tests: `tests/server/p13-customer-ux.test.js`
- Docs: `CHANGELOG.md`, `docs/TESTING.md`, `project-management/{DEVELOPMENT_LOG,HANDOFF}.md`

---

## 7. Tests Performed
- `npm.cmd --prefix client run build` — **Passed** (`8.34s`, `1741` modules).
- `node tests/client/ssr-smoke.mjs` — **18/18 routes rendered**, zero demo-banner leaks, strict role nav isolation passed.
- `node --test --test-timeout=15000 tests/server/*.test.js` — **58 passed, 0 failed, 1 skipped** (`11120.17ms`), including `tests/server/p13-customer-ux.test.js` (past/exact departure times, timezone rollovers, `formatDelayShiftMessage`, UX helpers, live `CALLED`/`TURN_CALLED`, call cancellation, `IN_SERVICE → COMPLETED`, offline disconnect/reconnect + REST resync).

---

## 8. Exact Next Action
1. Once Render finishes auto-deploying this commit, run `npm.cmd --prefix server run db:bootstrap` once against your Turso database (uses `server/.env` automatically; password prompt is hidden).
2. Sign in at `https://queueless-dxq4.onrender.com/login`, create Step 1 & Step 2 QR codes at `/admin/qr-codes`, open a counter at `/staff`, and run an end-to-end scan/verify test on mobile (`ENV-002`).
