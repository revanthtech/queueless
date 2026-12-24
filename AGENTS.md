# AGENTS.md — QueueLess AI Development Contract

> This file is the authoritative instruction set for every AI coding assistant and human contributor working on **QueueLess** across **Antigravity, Cursor, VS Code, GitHub Copilot, Windsurf, Claude Code, Codex**, and any other tool. Do not rely on chat history as the source of truth—always rely on this file and the repository documentation.

---

## 1. Project Identity

- **Project Name:** QueueLess
- **Product Vision:** A smart QR-based queue management and return-time prediction platform that helps customers avoid unnecessary physical waiting at hospitals, clinics, salons, diagnostic centres, and service centres.
- **Core Concept:** `SCAN → GET TOKEN → LEAVE → TRACK → RETURN → VERIFY → GET SERVED`
- **Current Phase:** Phase 11 — Turso/libSQL async database migration (`@libsql/client`) completed locally (`file:local.db` & Turso-ready config; `51/51` executed tests passing, `1` live Turso smoke test skipped pending cloud credentials). Ready for Phase 12 cloud deployment (Turso + hosting selection `PD-006`).
- **Non-Negotiable Domain Rule:** **Never promise exact waiting times.** Always present **estimated return windows** (e.g., *"Estimated return window: 11:20 AM – 11:35 AM"*), clearly framed as estimates that may shift with live queue conditions.

---

## 2. Approved Technology Stack

Do **not** add, replace, or introduce extra frameworks, ORMs, state libraries, CSS frameworks, or paid services without explicit user approval.

| Layer | Approved Technology |
| --- | --- |
| Frontend | React, JavaScript, Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | SQLite |
| Real-time | Socket.IO |
| QR Scanning | `html5-qrcode` |
| Version Control | Git, GitHub |

Any additional dependency (e.g., test runner, validation library, auth/hashing library, QR code generator, migration tool, hosting service, SMS/email provider) must be approved before installation and recorded in `docs/TECHNICAL_DECISIONS.md`.

---

## 3. Permanent Project Structure

Do **not** restructure, rename, or move these folders or core files without explicit user permission.

```text
QueueLess/
├── AGENTS.md
├── README.md
├── CHANGELOG.md
├── .gitignore
├── docs/
│   ├── PROJECT_OVERVIEW.md
│   ├── REQUIREMENTS.md
│   ├── SYSTEM_ARCHITECTURE.md
│   ├── DATABASE_DESIGN.md
│   ├── API_DOCUMENTATION.md
│   ├── UI_UX_GUIDELINES.md
│   ├── FEATURE_SPECIFICATIONS.md
│   ├── TECHNICAL_DECISIONS.md
│   ├── TESTING.md
│   ├── DEPLOYMENT.md
│   └── screenshots/
├── project-management/
│   ├── MASTER_PLAN.md
│   ├── TASK_TRACKER.md
│   ├── DEVELOPMENT_LOG.md
│   ├── KNOWN_ISSUES.md
│   └── HANDOFF.md
├── client/          # React + JavaScript + Vite + Tailwind CSS v4 + html5-qrcode + socket.io-client (Phase 8 complete)
├── server/          # Node.js + Express.js + @libsql/client (local file:local.db / Turso) + qrcode + socket.io (Phase 11 complete)
└── tests/           # Automated server tests (node:test, Phase 11: 51/51 passed, 1 skipped) + load test + CI SSR smoke
```

---

## 4. Mandatory Reading Order Before Any Task

Before planning, editing, or writing code, read:

1. `AGENTS.md` (this file)
2. `project-management/HANDOFF.md`
3. `project-management/TASK_TRACKER.md`
4. `project-management/KNOWN_ISSUES.md`
5. Relevant technical docs for the task:
   - Product/scope questions → `docs/PROJECT_OVERVIEW.md`, `docs/REQUIREMENTS.md`
   - Feature behaviour & edge cases → `docs/FEATURE_SPECIFICATIONS.md`
   - Architecture & real-time events → `docs/SYSTEM_ARCHITECTURE.md`
   - Schema & state transitions → `docs/DATABASE_DESIGN.md`
   - REST & Socket.IO contracts → `docs/API_DOCUMENTATION.md`
   - UI design, accessibility & copy → `docs/UI_UX_GUIDELINES.md`
   - Approved choices & rationale → `docs/TECHNICAL_DECISIONS.md`
   - Test strategy & criteria → `docs/TESTING.md`
   - Hosting, env vars & security → `docs/DEPLOYMENT.md`

---

## 5. Strict AI Development Rules

1. **Read before acting:** Read `AGENTS.md` and the relevant docs before generating or modifying any file.
2. **Respect approved architecture:** Never change the approved architecture or technology stack without explicit user permission.
3. **Preserve folder structure:** Never restructure, rename, or create unnecessary top-level directories without permission.
4. **Preserve working code:** Never overwrite working code unnecessarily. Make targeted, minimal edits.
5. **Never remove functionality:** Never delete or disable existing features, docs, or tests without explicit approval.
6. **One feature at a time:** Implement a single scoped task/feature per cycle; do not mix unrelated refactors or future phases.
7. **Test before completing:** Run relevant tests/checks before marking any task `Completed`. Never claim code is implemented or tested unless you actually built and ran it.
8. **Update documentation continuously:** After any meaningful change, update the affected `docs/*.md`, `CHANGELOG.md`, `project-management/DEVELOPMENT_LOG.md`, `project-management/TASK_TRACKER.md`, `project-management/KNOWN_ISSUES.md` (if needed), and `project-management/HANDOFF.md`.
9. **Stay IDE-agnostic:** Do not put critical instructions inside IDE-specific folders (e.g., `.cursorrules`, `.vscode/`, `.antigravity/`) as the sole source of truth. Keep rules and context in this repository's Markdown files.
10. **No reliance on chat memory:** Write decisions, assumptions, issues, and handoff state directly into the repo files.
11. **Protect secrets:** Never commit secrets, passwords, API keys, tokens, real `.env` files, or production SQLite databases. Commit only documented variable *names* (e.g., future `.env.example` with placeholder values).
12. **Ask when ambiguous:** If a requirement, dependency, or design trade-off is unresolved (see `project-management/KNOWN_ISSUES.md`), ask the user before making irreversible decisions.

---

## 6. Domain & Engineering Guardrails

- **Estimated Return Windows Only:** Every UI view, API response, and notification must expose `estimated_return_window_start` and `estimated_return_window_end` (or equivalent range), never a guaranteed exact wait time or exact serve time.
- **Dual-QR Security:** Registration QR codes (`REGISTRATION`) and return/arrival verification QR codes (`ARRIVAL_VERIFICATION`) must be distinct, server-validated, and cannot substitute for one another.
- **Server-Authoritative State:** All token numbers, queue positions, status transitions, priority flags, and estimated return windows are computed and enforced on the server, never trusted from the client.
- **Staff Oversight on Priority:** Emergency and priority elevation must require staff or admin authority and record an auditable reason.
- **Role Separation:** Strictly enforce `CUSTOMER`, `STAFF`, and `ADMIN` authorization on every endpoint and Socket.IO room subscription.
- **Mobile-First & Accessible:** Customer flows must work smoothly on mobile browsers with camera permission handling, clear fallbacks, readable contrast (WCAG 2.1 AA), and non-color status cues.
- **SQLite Discipline:** Enable foreign keys (`PRAGMA foreign_keys = ON`), use transactions for token generation and queue mutations, avoid long-held write locks, and store timestamps in ISO-8601 UTC.

---

## 7. Task Lifecycle & Handoff Protocol

### Allowed `TASK_TRACKER.md` Statuses
Use **only** these four exact values:
- `Not Started`
- `In Progress`
- `Completed`
- `Blocked`

### Definition of Done (for future implementation tasks)
A task may be marked `Completed` only when:
1. Code/docs match `docs/REQUIREMENTS.md` and `docs/FEATURE_SPECIFICATIONS.md`.
2. Relevant automated or manual verification has actually been executed and recorded.
3. No secrets, dead debug files, or unapproved dependencies were introduced.
4. Affected documentation, `CHANGELOG.md`, `DEVELOPMENT_LOG.md`, `TASK_TRACKER.md`, and `HANDOFF.md` are updated.

### Mandatory `HANDOFF.md` Fields
Always keep these sections current at the end of every work session:
- Current development phase
- Last completed task
- Current task
- Pending tasks
- Known issues
- Files changed
- Tests performed
- Exact next action

---

## 8. Git Hygiene

- Use concise, descriptive commit messages referencing the phase or task (e.g., `docs(phase-1): establish project foundation and documentation`).
- Review `git status` and `git diff` before committing.
- Never commit `.env`, database files (`*.db`, `*.sqlite*`), `node_modules/`, build outputs, or OS clutter.
- Remember: Git does not track empty directories (`client/`, `server/`, `tests/`, `docs/screenshots/`) until files are added to them.
