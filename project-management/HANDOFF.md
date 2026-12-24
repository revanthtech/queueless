# QueueLess — Session Handoff

> Update this file at the end of **every** work session. Any AI coding IDE (Antigravity, Cursor, VS Code, etc.) or human developer must read `AGENTS.md` and this file first to resume seamlessly without chat history.

---

## 1. Current Development Phase
- **Phase 5: Live queue tracking (Socket.IO)** — **Completed** (`P5-01` & `P5-02` done, verified, committed & pushed)
- **Next Phase:** Phase 6: Smart return-time prediction (**Not Started**)

---

## 2. Last Completed Task
- **P5-01 & P5-02:** Installed `socket.io` (`server/`, `0` vulnerabilities) and `socket.io-client` (`client/`, `0` vulnerabilities). Implemented authorized server-derived Socket.IO rooms (`token:*`, `service:*:public`, `staff:service:*`, `admin:establishment:*`) with monotonic `seq`/`event_id` post-commit emitters (`socketServer.js`), wired post-commit emits in `queueService.js`, added Vite `/socket.io` WS proxy, `realtimeDedupe.js`, lazy `useTokenRealtime.js` (auto REST resync on reconnect/`visibilitychange`/`online`), and `ConnectionStatusBadge.jsx` (`Live` / `Connecting…` / `Reconnecting…` / `Offline`) into `LiveTokenPage.jsx`. Verified `30/30` server tests, clean client build (`1736` modules), and `15/15` SSR routes.

---

## 3. Current Task
- None active (Phase 5 complete and paused cleanly before Phase 6).

---

## 4. Pending Tasks
- **Phase 6 (`P6-01`–`P6-04`):** Duration sample recording & outlier filtering, dynamic return-window engine & zero-counter handling, `travel_time_buffer_minutes` update API (`PATCH /api/v1/public/tokens/:trackingToken/preferences`) & live UI editing, and automated/staff-triggered `DELAY_ALERT` notifications.
- **Phase 7–10:** See [TASK_TRACKER.md](TASK_TRACKER.md).

---

## 5. Known Issues & Remaining Demo Placeholders
- **`ENV-002`:** Real mobile browser camera scanning (`html5-qrcode`) requires HTTPS and should be tested on Android Chrome & iOS Safari during Phase 7/9.
- **`ENV-004`:** Automated Chrome browser QA unavailable (`DevToolsActivePort` missing). Live visual/click spot-check at `390px`/`768px`/`1280px` is recommended.
- **`ENV-005`:** PowerShell execution policy blocks `npm.ps1` — use `npm.cmd`.
- **Intentional demo previews still preserved on `/customer`, `/staff`, `/admin`:** Live Staff/Admin consoles connect in Phase 8.
- Unresolved decisions (`UA-005`, `UA-007`–`UA-012`) remain tracked in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

---

## 6. Files Changed (Phase 5)
- Packages: `server/package{,-lock}.json` (`socket.io`), `client/package{,-lock}.json` (`socket.io-client`)
- Backend: `server/src/realtime/socketServer.js`, `server/src/services/queueService.js`, `server/src/server.js`
- Frontend: `client/vite.config.js` (`/socket.io` WS proxy), `client/src/utils/realtimeDedupe.js`, `client/src/hooks/useTokenRealtime.js`, `client/src/components/common/ConnectionStatusBadge.jsx`, `client/src/pages/customer/LiveTokenPage.jsx`
- Tests: `tests/server/p5-realtime.test.js`
- Docs: `AGENTS.md`, `README.md`, `CHANGELOG.md`, `docs/TESTING.md`, `project-management/{MASTER_PLAN,TASK_TRACKER,DEVELOPMENT_LOG,HANDOFF}.md`

---

## 7. Tests Performed
- `npm.cmd --prefix server test` (`node:test`) — **30/30 passed** (`5138.98ms`), including live Socket.IO event delivery to all 4 room types, zero PII/token leaks in public summary, zero raw `tracking_token` in staff deltas, unauthorized & cross-establishment denials, zero emission on failed registration, disconnect/reconnect + REST resync, and `shouldAcceptRealtimeEvent` stale/duplicate rejection.
- `npm.cmd --prefix client run build` — **Passed** (`16.60s`, `1736` modules; `socket.io-client` lazy-chunked into `esm-D0sFDS_k.js` and `html5-qrcode` into `esm-D8yg_Z1A.js`).
- `verify-phase4.mjs` (SSR) — **15/15 routes rendered cleanly** + `extractQrToken` + role-isolation assertions passed.
- **Not verified automatically:** Physical mobile camera scanning over HTTPS (`ENV-002`) and automated Chrome DevTools click checks (`ENV-004`).

---

## 8. Exact Next Action
1. Read `AGENTS.md`, `docs/SYSTEM_ARCHITECTURE.md` (§6 Prediction Engine), `docs/FEATURE_SPECIFICATIONS.md` (`F-04`, `F-05`, `F-06`, `F-08`), and `docs/API_DOCUMENTATION.md`.
2. Begin **Phase 6 (`P6-01`–`P6-04`)** — `service_duration_samples` outlier filtering, dynamic return-window prediction engine, `travel_time_buffer_minutes` edit endpoint + UI, and automated/staff `DELAY_ALERT` notifications.
