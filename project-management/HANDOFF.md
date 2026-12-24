# QueueLess — Session Handoff

> Update this file at the end of **every** work session. Any AI coding IDE (Antigravity, Cursor, VS Code, etc.) or human developer must read `AGENTS.md` and this file first to resume seamlessly without chat history.

---

## 1. Current Development Phase
- **Phase 10: Deployment and final documentation** — **In Progress** (all **local production-readiness tooling** completed, verified, committed & pushed; external hosting deployment pending user selection of **`PD-006` / `UA-010`**)

---

## 2. Last Completed Task
- **Phase 10 Production Readiness Tooling:** Implemented single-service Express static serving of `client/dist` (`SERVE_CLIENT`, `CLIENT_DIST_DIR`, HTTPS `APP_PUBLIC_URL` guard, SPA/API CSP split, `/api/*` + `/socket.io/*` + missing `/assets/*` exclusions), online SQLite backup & safe restore CLIs (`server/src/db/{backup,restore}.js` using `node:sqlite` `backup()` with single-file normalization, `PRAGMA integrity_check`, SHA-256, overwrite guard, and auto safety copies), GitHub Actions CI (`.github/workflows/ci.yml`), reproducible `tests/client/ssr-smoke.mjs`, `tests/server/p10-production.test.js`, and complete `docs/DEPLOYMENT.md`. Diagnosed & fixed WAL sidecar leftovers in `backup.js` and keep-alive test teardown in `p10-production.test.js`.

---

## 3. Current Task
- Waiting for user approval of external hosting provider (**`PD-006` / `UA-010`**) to complete live deployment, HTTPS camera testing (`ENV-002`), screenshots, and `v1.0.0` release tag.

---

## 4. Pending Tasks
- **`P10-01` (Blocked — awaiting user choice):** Select hosting provider with **persistent local disk** + single Node.js 24 writer + HTTPS/WSS (`PD-006` / `UA-010`).
- **`P10-02` (In Progress):** Deploy to chosen host, configure env secrets, verify `/api/v1/health`, `wss://` Socket.IO, scheduled daily backups, and run on-device mobile HTTPS QR scan (`ENV-002`).
- **`P10-03` (In Progress):** Capture live screenshots into `docs/screenshots/` and tag `v1.0.0`.
- Non-blocking open product/legal items (`UA-005`, `UA-007`, `UA-008`, `UA-011`, `UA-012`) tracked in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

---

## 5. Known Issues & Remaining Blockers
- **`PD-006` / `UA-010`:** No external hosting provider selected yet. Must support persistent volume for SQLite, single writer process, Node.js 24+, and TLS/HTTPS + WSS.
- **`ENV-002`:** Real mobile browser camera scanning (`html5-qrcode`) requires HTTPS on Android Chrome & iOS Safari.
- **`ENV-004`:** Automated Chrome browser QA unavailable on this host (`DevToolsActivePort` missing). Live visual/print-preview spot-check recommended before public launch.
- **`ENV-005`:** PowerShell execution policy blocks `npm.ps1` — use `npm.cmd`.
- No known open critical or high code/security defects.

---

## 6. Files Changed (Phase 10)
- Server: `server/src/config/env.js`, `server/src/middleware/securityHeaders.js`, `server/src/app.js`, `server/src/db/{backup,restore}.js`, `server/.env.example`, `server/package.json`
- CI & Tests: `.github/workflows/ci.yml`, `tests/client/ssr-smoke.mjs`, `tests/server/p10-production.test.js`
- Docs: `AGENTS.md`, `README.md`, `CHANGELOG.md`, `docs/{DEPLOYMENT,TESTING}.md`, `project-management/{KNOWN_ISSUES,MASTER_PLAN,TASK_TRACKER,DEVELOPMENT_LOG,HANDOFF}.md`

---

## 7. Tests Performed
- `node --test --test-timeout=15000 tests/server/*.test.js` — **48/48 passed** (`8275.15ms`), including `p10-production.test.js` (production HTTPS guard, real `client/dist` static serving, SPA fallback, CSP split, `/api/*` & `/socket.io/*` & missing `/assets/*` isolation, Socket.IO connect, online WAL backup with zero sidecar leftovers, corrupt/missing rejection, overwrite protection, forced restore with `*.pre-restore-*.sqlite` safety copy).
- `node tests/client/ssr-smoke.mjs` — **18/18 routes rendered cleanly**, `extractQrToken`, content assertions, and strict role navigation isolation passed.
- `.github/workflows/ci.yml` — Structural/tab/order check passed (full YAML parser `PyYAML` not installed locally).

---

## 8. Exact Next Action
1. User selects hosting provider (`PD-006` / `UA-010`) supporting persistent local disk, Node.js 24+, and HTTPS/WSS.
2. Deploy following [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md), complete post-deploy smoke checklist (including `ENV-002` mobile HTTPS camera scan & scheduled daily `db:backup`), add screenshots to `docs/screenshots/`, and tag `v1.0.0`.
