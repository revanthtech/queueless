# QueueLess — Master Plan (10-Phase Roadmap)

> **Core Concept:** `SCAN → GET TOKEN → LEAVE → TRACK → RETURN → GET SERVED`
> **Stack:** React, JavaScript, Tailwind CSS · Node.js, Express.js · SQLite · Socket.IO · `html5-qrcode` · Git, GitHub

---

## Roadmap Overview

| Phase | Name | Goal | Status |
| --- | --- | --- | --- |
| 1 | Project foundation and documentation | Establish IDE-agnostic structure, rules, architecture, specs, and tracking docs | Completed |
| 2 | Frontend foundation and UI | Scaffold React + Tailwind CSS app shell, design tokens, and core accessible UI layouts | Completed |
| 3 | Backend and database | Scaffold Express API, SQLite schema/migrations, auth/RBAC, health & seed setup | Completed |
| 4 | Customer registration and QR tokens | Implement `REGISTRATION` QR validation, service selection, atomic token generation | Completed |
| 5 | Live queue tracking | Integrate Socket.IO rooms, live customer token view, reconnection resync, connection UI | Completed |
| 6 | Smart return-time prediction | Implement dynamic duration rolling estimate, window spread, travel-time buffer, delay alerts | Completed |
| 7 | Physical return verification | Implement second `ARRIVAL_VERIFICATION` QR flow, camera scanning, manual staff override | Completed |
| 8 | Staff and admin dashboards | Complete live queue console, absence/requeue, priority audit, CRUD, QR posters, analytics | Completed |
| 9 | Testing and security | Execute unit, integration, E2E, RBAC, concurrency, accessibility & real-device QR testing | Completed |
| 10 | Deployment and final documentation | Production static serving, SQLite backup/restore CLIs, CI workflow, deployment runbook | Completed |
| 11 | Turso / `@libsql/client` migration | Unified async DB layer for local `file:local.db` & Turso, tx integrity, `db:sync`, load test | Completed |
| 12 | Cloud deployment & final release | Provision Turso + HTTPS/WSS host (`PD-006`), live smoke/camera check, screenshots, `v1.0.0` | Not Started |

---

## Detailed Phase Breakdown

### Phase 1: Project Foundation and Documentation *(Completed)*
- **Deliverables:** `AGENTS.md`, `README.md`, `CHANGELOG.md`, `.gitignore`, 10 `docs/*.md` files, 5 `project-management/*.md` files, empty `client/`, `server/`, `tests/`, `docs/screenshots/`.
- **Exit Criteria:** Complete documentation suite aligned with approved stack; no app code written; no packages installed; ready for Git commit.

### Phase 2: Frontend Foundation and UI
- **Prerequisites:** Approval of frontend bundler/tooling (PD-001) and Node/package setup.
- **Deliverables:** React + JavaScript + Tailwind CSS setup in `client/`, reusable UI primitives (buttons, cards, status pills, modals, banners, skeletons), responsive shell routes for Customer / Staff / Admin views using mock data only (no exact wait-time copy!), accessibility baseline.
- **Exit Criteria:** Responsive UI compiles cleanly and matches `docs/UI_UX_GUIDELINES.md` across mobile (`360px+`), tablet, and desktop.

### Phase 3: Backend and Database
- **Prerequisites:** Approval of SQLite driver (PD-002) and auth/hashing approach (PD-003).
- **Deliverables:** Express app in `server/`, `.env.example`, startup config validation, SQLite schema initialization with `PRAGMA foreign_keys = ON` and `WAL`, repositories, Staff/Admin auth + RBAC middleware, `/api/v1/health`, minimal dev seed script.
- **Exit Criteria:** Server boots cleanly, migrations create all tables/constraints, auth & RBAC verified, health check returns OK.

### Phase 4: Customer Registration and QR Tokens
- **Prerequisites:** Phase 2 & Phase 3 completed; QR generation approach confirmed (PD-004).
- **Deliverables:** `REGISTRATION` QR validation API, `html5-qrcode` scanner view + camera fallbacks, service selection UI, atomic daily token sequence generator, idempotent `POST /api/v1/public/tokens`, private `tracking_token` issuance, digital token card.
- **Exit Criteria:** Concurrent registration produces unique tokens; wrong/revoked QR rejected; customer reaches live token page.

### Phase 5: Live Queue Tracking
- **Prerequisites:** Phase 4 completed.
- **Deliverables:** Socket.IO server/client setup, authorized room joins (`token:*`, `service:*:public`, `staff:service:*`, `admin:establishment:*`), post-commit event emission, Live/Reconnecting/Offline status UI, automatic REST resync on reconnect/tab focus.
- **Exit Criteria:** Queue mutations reflect live across open clients; dropped connection recovers cleanly; no private data leaks in public rooms.

### Phase 6: Smart Return-Time Prediction
- **Prerequisites:** Phase 5 completed.
- **Deliverables:** `service_duration_samples` recording & outlier filtering, dynamic duration estimator, active counter scaling, uncertainty window calculator (`estimated_return_window_start`/`end`), `travel_time_buffer_minutes` edit & `recommended_return_prompt_at`, automated + staff-triggered `DELAY_ALERT` notifications.
- **Exit Criteria:** Unit tests validate window math, zero-counter handling, outlier resistance, buffer shifts without reordering, and thresholded delay alerts.

### Phase 7: Physical Return Verification
- **Prerequisites:** Phase 5 & Phase 6 completed.
- **Deliverables:** `ARRIVAL_VERIFICATION` QR endpoints & UI scanner from tracking screen, cross-establishment & wrong-QR rejection, idempotent rescan, `ARRIVED_VERIFIED` status badge pushed live to Staff, audited manual staff override modal.
- **Exit Criteria:** Full dual-QR round-trip verified on real mobile browser (HTTPS) and wrong QR types are rejected cleanly.

### Phase 8: Staff and Admin Dashboards
- **Prerequisites:** Phase 7 completed.
- **Deliverables:**
  - **Staff:** Live queue console, counter status controls, atomic **Call Next**, complete/delay/absent/requeue/missed/cancel flows, walk-in assist, emergency/priority elevation with mandatory reason & immutable `priority_audit_logs`.
  - **Admin:** Establishments/departments/services/counters/staff CRUD, queue settings UI, QR create/rotate/revoke + print-ready posters, analytics dashboard (throughput, duration, peak hours, verified-before-call %, priority overrides, return-window accuracy).
- **Exit Criteria:** Complete role-separated workflows function end-to-end with full audit trails.

### Phase 9: Testing and Security
- **Prerequisites:** Phase 8 completed; test runner decision confirmed (PD-005).
- **Deliverables:** Automated unit, integration, concurrency, RBAC, and E2E suites in `tests/`; security audit (headers, CORS, rate limits, SQLi/XSS, secret check); WCAG 2.1 AA accessibility pass; mobile real-device QR verification; bug fixes.
- **Exit Criteria:** Critical scenarios from `docs/TESTING.md` pass with zero unresolved critical/high defects.

### Phase 10: Deployment and Final Documentation
- **Prerequisites:** Phase 9 completed; hosting provider approved (PD-006).
- **Deliverables:** Production HTTPS + WSS deployment with persistent SQLite disk, automated backup/restore drill, post-deploy smoke test, updated docs/screenshots/CHANGELOG/HANDOFF, v1.0.0 tag.
- **Exit Criteria:** Live site verified over HTTPS including mobile QR camera scanning; recovery & backup procedures validated.

---

## Key Cross-Phase Risks
- Browser camera permissions over non-HTTPS origins during mobile testing.
- SQLite write contention / single-writer hosting constraint.
- Unclear prediction expectations if any UI copy accidentally slips into exact-time phrasing.
- Scope creep into paid notification/SMS gateways without explicit approval.
