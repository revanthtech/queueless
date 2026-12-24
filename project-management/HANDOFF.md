# QueueLess — Session Handoff

> Update this file at the end of **every** work session. Any AI coding IDE (Antigravity, Cursor, VS Code, etc.) or human developer must read `AGENTS.md` and this file first to resume seamlessly without chat history.

---

## 1. Current Development Phase
- **Phase 12: Live Cloud Deployment & Production Integration** — **In Progress** (Render live at `https://queueless-dxq4.onrender.com`, Turso migrated & verified, bootstrap CLI added, all demo fallbacks removed from Customer/Staff/Admin portals; awaiting one-time `db:bootstrap` admin creation by user)

---

## 2. Last Completed Task
- Fixed and upgraded customer call audio alerts (`client/src/utils/turnAlerts.js`, `client/src/pages/customer/LiveTokenPage.jsx`): persistent reusable `AudioContext` (resumed on user gesture + `statechange` monitoring), louder pleasant `E5 → A5` two-tone bell chime with soft harmonics and `DynamicsCompressor` (`peakGain = 0.55`), **3× chime** with `0.38s` gaps on new `TURN_CALLED` events, phone vibration where supported, independent **`Test sound`** button, honest `enabled`/`blocked`/`error`/`unsupported` status display, persistent `sessionStorage` deduplication across `token:updated` / `notification:created` / reconnects / page refreshes, and sticky green `"YOUR TURN NOW"` acknowledgement control. Verified with `tests/server/p14-audio-alerts.test.js` (**63 passed, 0 failed, 1 skipped**).
- Previous: Redesigned customer token tracking (`LiveTokenPage.jsx`, `departureGuidance.js`, `formatters.js`, `tokenRepository.js`, `predictionService.js`, `queueService.js`).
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
- Client: `client/src/utils/turnAlerts.js`, `client/src/pages/customer/LiveTokenPage.jsx`
- Tests: `tests/server/p14-audio-alerts.test.js`
- Docs: `CHANGELOG.md`, `docs/TESTING.md`, `project-management/{DEVELOPMENT_LOG,HANDOFF}.md`

---

## 7. Tests Performed
- `npm.cmd --prefix client run build` — **Passed** (`8.93s`, `1742` modules).
- `node tests/client/ssr-smoke.mjs` — **18/18 routes rendered**, zero demo-banner leaks, strict role nav isolation passed.
- `node --test --test-timeout=15000 tests/server/*.test.js` — **63 passed, 0 failed, 1 skipped** (`11377.31ms`), including `tests/server/p14-audio-alerts.test.js` (chime synthesis/loudness/3× gaps, persistent `AudioContext` reuse/resume/disposal, blocked/unsupported handling, vibration safety, refresh/reconnect dedupe & ack persistence, and live `called_at`/`created_at` parity).

---

## 8. Exact Next Action
1. Once Render finishes auto-deploying this commit, run `npm.cmd --prefix server run db:bootstrap` once against your Turso database (uses `server/.env` automatically; password prompt is hidden).
2. Sign in at `https://queueless-dxq4.onrender.com/login`, create Step 1 & Step 2 QR codes at `/admin/qr-codes`, open a counter at `/staff`, and run an end-to-end scan/verify test on mobile (`ENV-002`).
