# QueueLess — Known Issues, Risks & Unresolved Assumptions

> Track active bugs, architectural constraints, and unresolved assumptions here so no contributor or AI IDE gets surprised.

---

## Active Bugs / Defects
- None yet (no application code exists as of Phase 1).

---

## Unresolved Assumptions & Decisions Requiring Approval

| ID | Topic | Current Assumption / Question | Needed By | Status |
| --- | --- | --- | --- | --- |
| UA-001 | Frontend bundler / tooling (`PD-001`) | Resolved in Phase 2 (`ADR-012`): Vite + React Router + Tailwind CSS v4 (`@tailwindcss/vite`) + Lucide React + npm. | Phase 2 | Resolved |
| UA-002 | SQLite Node.js driver (`PD-002`) | Choice between `better-sqlite3`, `sqlite3`, or Node built-in `node:sqlite` (depends on installed Node version). | Phase 3 | Open |
| UA-003 | Staff/Admin auth transport & password hashing (`PD-003`) | `HttpOnly` session cookies vs JWT bearer tokens, and hashing package (`crypto.scrypt` built-in vs `bcrypt`/`argon2`). | Phase 3 | Open |
| UA-004 | QR code *generation* for Admin print posters (`PD-004`) | `html5-qrcode` handles *scanning*; generating printable QR images requires choosing an open-source library or SVG generator. | Phase 4 / 8 | Open |
| UA-005 | External notification channels | Current plan covers **in-app / real-time Socket.IO alerts** (and optional browser Notification API when open). SMS, WhatsApp, email, or push services are **not** approved (would require external/paid providers). | Before Phase 6 | Open |
| UA-006 | Multi-tenant scope vs single-establishment launch | Schema supports multiple establishments (`establishment_id` everywhere), with optional global admin later. Need confirmation whether v1 UI supports managing multiple establishments from one Admin account or one establishment per deployment. | Phase 3 / 8 | Open |
| UA-007 | Automated absence transition behavior | Currently documented as **staff-triggered** `mark-absent` after UI highlights overdue grace period (human-in-the-loop). Confirm whether automatic timeout marking is ever desired. | Phase 8 | Open |
| UA-008 | Customer data retention & privacy policy | Confirm how long optional `customer_name`, `notifications`, and completed `queue_tokens` should be retained (or anonymized) for clinics/hospitals. | Phase 9 / 10 | Open |
| UA-009 | Automated test runner selection (`PD-005`) | Node's built-in `node:test` needs zero dependencies; React component/E2E test tooling requires approval. | Phase 9 | Open |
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
