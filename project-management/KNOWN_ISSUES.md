# QueueLess — Known Issues, Risks & Unresolved Assumptions

> Track active bugs, architectural constraints, and unresolved assumptions here so no contributor or AI IDE gets surprised.

---

## Active Bugs / Defects
- **Fixed in Phase 9:**
  - `server/src/server.js` `emitterProxy` omitted `emitPriorityAlert` and `emitCounterUpdated`, preventing live Socket.IO delivery of priority alerts and counter status changes in production topology. Fixed and covered by `tests/server/p9-security-e2e.test.js`.
  - `client/src/pages/admin/AdminQrPostersPage.jsx` used `dangerouslySetInnerHTML` for QR SVG preview; replaced with `<img src={qr.data_url} ... />` (0 dangerous DOM sinks across `client/src/`).
  - Hardened IP-level login spray rate limiting, public tracking read rate limiting, API `Content-Security-Policy` header, password length bounds (`<= 128`), IANA timezone validation, email format validation, duplicate department rename handling (`409`), and `priority-audit` `limit` clamping (`1..200`).
- **Fixed in Phase 10:**
  - `server/src/db/backup.js` initially left `*.tmp-*-wal`/`*-shm` sidecars after `verifySqliteIntegrity` opened a WAL-mode snapshot. Fixed by normalizing backup snapshots to `PRAGMA journal_mode = DELETE;` and cleaning up sidecars in `backup.js` & `restore.js`.
  - Added `--test-timeout=15000` to `server/package.json` `test` script and explicit keep-alive connection draining (`closeAllConnections?.()`) in `p10-production.test.js` after diagnosing a test shutdown hang caused by an assertion throwing before undici bodies were drained.
- **Fixed in Phase 11:**
  - Eliminated `@libsql/client` `TRANSACTION_ACTIVE` races on single-connection local SQLite clients by routing local reads and explicit `transaction('write')` blocks through a unified FIFO `opChain` in `server/src/db/client.js`.
  - Live Turso cloud integration test (`tests/server/p11-libsql-migration.test.js`) is prepared and **intentionally skipped** until `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are provided in Phase 12.
- No known open critical/high defects. See `ENV-002`, `ENV-004`, and `UA-010` (`PD-006`) below for remaining external/manual items.

---

## Unresolved Assumptions & Decisions Requiring Approval

| ID | Topic | Current Assumption / Question | Needed By | Status |
| --- | --- | --- | --- | --- |
| UA-001 | Frontend bundler / tooling (`PD-001`) | Resolved in Phase 2 (`ADR-012`): Vite + React Router + Tailwind CSS v4 (`@tailwindcss/vite`) + Lucide React + npm. | Phase 2 | Resolved |
| UA-002 | SQLite Node.js driver (`PD-002`) | Resolved in Phase 3 (`ADR-013`): Built-in `node:sqlite` (`DatabaseSync`) on Node `v24.15.0`, isolated behind repositories. | Phase 3 | Resolved |
| UA-003 | Staff/Admin auth transport & password hashing (`PD-003`) | Resolved in Phase 3 (`ADR-014`): `HttpOnly` SQLite-backed cookie sessions (SHA-256 hashed tokens) + built-in `node:crypto` `scrypt` with `timingSafeEqual`. | Phase 3 | Resolved |
| UA-004 | QR code *generation* for Admin print posters (`PD-004`) | Resolved in Phase 4 (`ADR-016`): `qrcode` package (SVG/data URL) in `server/` + `html5-qrcode` for scanning in `client/`. | Phase 4 | Resolved |
| UA-005 | External notification channels | Current plan covers **in-app / real-time Socket.IO alerts** (and optional browser Notification API when open). SMS, WhatsApp, email, or push services are **not** approved (would require external/paid providers). | Before Phase 6 | Open |
| UA-006 | Multi-tenant scope vs single-establishment launch | Resolved in Phase 3 (`ADR-015`): Single-establishment scoping for Staff/Admin in v1 while retaining `establishment_id` throughout the database schema. | Phase 3 | Resolved |
| UA-007 | Automated absence transition behavior | Currently documented as **staff-triggered** `mark-absent` after UI highlights overdue grace period (human-in-the-loop). Confirm whether automatic timeout marking is ever desired. | Phase 8 | Open |
| UA-008 | Customer data retention & privacy policy | Confirm how long optional `customer_name`, `notifications`, and completed `queue_tokens` should be retained (or anonymized) for clinics/hospitals. | Phase 9 / 10 | Open |
| UA-009 | Automated test runner selection (`PD-005`) | Resolved in Phase 9 (`ADR-017`): Built-in `node:test` + `node:assert/strict` for unit/integration/security/E2E API + Socket.IO tests (`45/45` passing) plus Vite SSR route/isolation verification. | Phase 9 | Resolved |
| UA-010 | Hosting provider & backup storage (`PD-006`) | Hosting must provide persistent local disk for SQLite + HTTPS + WSS. No provider selected yet. | Phase 10 | Open |
| UA-011 | Repository License & Contribution Policy | Open-source vs proprietary license not specified yet. | Before public GitHub repo | Open |
| UA-012 | Offline customer access / QR fallback for low-signal zones | Current plan assumes mobile internet for live tracking; staff walk-in assist covers no-smartphone/dead-battery users. | Phase 4 / 7 | Open |

---

## Known Environment / Git Notes

| ID | Note | Impact / Mitigation |
| --- | --- | --- |
| ENV-001 | Empty directories (`client/`, `server/`, `tests/`, `docs/screenshots/`) are not tracked by Git by default. | Expected in Phase 1; directories will automatically be tracked once real files are added in Phases 2+. |
| ENV-002 | Mobile browsers block camera access (`html5-qrcode`) over plain `http://` (except `localhost`). | Plan HTTPS (e.g., tunnel or local cert) for real-device LAN testing and mandatory TLS in staging/production. |
| ENV-003 | SQLite single-writer concurrency model. | Keep transactions brief, use WAL mode + `busy_timeout`, and deploy as a single Node.js writer process. |
| ENV-004 | Automated Chrome browser verification unavailable (`DevToolsActivePort` not found). | User manually reviewed initial Phase 2 in browser. Post-refinement visual/interaction check at `390px`, `768px`, and `1280px` is recommended (or enable `chrome://inspect/#remote-debugging` for automated browser QA). |
| ENV-005 | Windows PowerShell execution policy blocks `npm.ps1`. | Invoke `npm.cmd` in PowerShell (or run commands from CMD/Git Bash). |
