# QueueLess

**Smart QR-based queue management and return-time prediction platform.**

QueueLess eliminates unnecessary physical waiting at hospitals, clinics, salons, diagnostic centres, and service centres.

> **Core Concept:** `SCAN → GET TOKEN → LEAVE → TRACK → RETURN → VERIFY → GET SERVED`

---

## Current Status

- **Phase:** Phase 11 — Turso / `@libsql/client` migration (**Completed locally**; live Turso cloud smoke test skipped until credentials provided)
- **Frontend (`client/`):** Vite + React (JavaScript) + Tailwind CSS v4 + `html5-qrcode` + lazy-loaded `socket.io-client` + live Staff/Admin dashboards (unchanged; production build green)
- **Backend (`server/`):** Express (`^4.21.2`) + unified async **`@libsql/client`** (local `file:local.db` & remote Turso via `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`) + `qrcode` + `socket.io` + deterministic `predictionService` + single-service `client/dist` serving + `db:sync` safe transfer utility
- **CI/CD (`.github/workflows/ci.yml`):** Automated Node.js 24 install, client build, server test suite, and 18-route SSR smoke check
- **Tests (`tests/`):** `51/51` executed `node:test` tests passing (`0` failed, `1` live Turso test skipped without cloud credentials) + `50/50` concurrent token load test (`192ms`) + `18/18` SSR routes verified
- **Remaining Before Live Launch (Phase 12):** Provision Turso database + hosting provider (`PD-006`), run live Turso smoke test, run on-device mobile HTTPS camera check (`ENV-002`), and visual spot-check (`ENV-004`)

---

## How It Works

1. Customer physically visits an establishment and scans its **registration QR code**.
2. Customer selects a department, doctor, or service.
3. Customer receives a **digital queue token**.
4. Customer leaves the waiting area and tracks progress remotely in real time.
5. QueueLess predicts an **estimated return window** (never a guaranteed exact wait time), factoring in an optional travel-time buffer.
6. Customer receives timely return and delay alerts.
7. Customer returns and scans a **second QR code** to verify physical arrival.
8. Staff verifies arrival and calls the customer for service.

---

## User Roles

- **Customer:** Scan QR codes, select service, receive digital token, track queue remotely, receive return notifications, verify physical arrival.
- **Staff:** Manage live queues, verify arrived customers, call next token, mark completed/absent/delayed, handle emergency/priority cases with audit oversight.
- **Admin:** Manage establishments, departments, services, and staff; configure queue & prediction settings; view operational analytics.

---

## Approved Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, JavaScript, Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | SQLite |
| Real-time | Socket.IO |
| QR Scanning | `html5-qrcode` |
| Version Control | Git, GitHub |

No additional frameworks or paid services may be introduced without explicit approval.

---

## Repository Structure

```text
QueueLess/
├── AGENTS.md                  # Mandatory AI & contributor instructions
├── README.md                  # Project entry point (this file)
├── CHANGELOG.md               # Version and milestone history
├── .gitignore                 # Git ignore rules
├── docs/                      # Product, architecture, API, UI, DB & ops docs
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
│   └── screenshots/           # UI screenshots (empty until Phase 2+)
├── project-management/        # Roadmap, tracking, logs & IDE-agnostic handoff
│   ├── MASTER_PLAN.md
│   ├── TASK_TRACKER.md
│   ├── DEVELOPMENT_LOG.md
│   ├── KNOWN_ISSUES.md
│   └── HANDOFF.md
├── client/                    # React + Vite + Tailwind CSS v4 frontend (Phase 2 complete)
├── server/                    # Node.js/Express + node:sqlite backend (Phase 3 complete)
└── tests/                     # Automated node:test suites (Phase 3: 19/19 passing)
```

---

## Documentation Index

| Document | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Strict rules and workflow for AI coding tools and contributors |
| [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md) | Vision, workflows, users, unique features, and scope |
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) | Functional and non-functional requirements |
| [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md) | Frontend, backend, SQLite, Socket.IO, and prediction architecture |
| [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) | ER model, tables, fields, constraints, indexes, and token states |
| [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) | Planned REST endpoints and Socket.IO event contracts |
| [docs/UI_UX_GUIDELINES.md](docs/UI_UX_GUIDELINES.md) | Design system, accessibility, responsiveness, and UX copy rules |
| [docs/FEATURE_SPECIFICATIONS.md](docs/FEATURE_SPECIFICATIONS.md) | Detailed behaviour and edge cases for every feature |
| [docs/TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md) | Architecture decision records (ADRs) and stack rationale |
| [docs/TESTING.md](docs/TESTING.md) | Unit, integration, E2E, security, and device testing plan |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Planned environments, configuration, SQLite persistence & security |
| [project-management/MASTER_PLAN.md](project-management/MASTER_PLAN.md) | 10-phase development roadmap and milestones |
| [project-management/TASK_TRACKER.md](project-management/TASK_TRACKER.md) | Live task statuses across all phases |
| [project-management/DEVELOPMENT_LOG.md](project-management/DEVELOPMENT_LOG.md) | Chronological record of project work |
| [project-management/KNOWN_ISSUES.md](project-management/KNOWN_ISSUES.md) | Known issues, risks, and unresolved assumptions |
| [project-management/HANDOFF.md](project-management/HANDOFF.md) | Current session state and exact next action |

---

## Development Roadmap

1. **Phase 1:** Project foundation and documentation *(Completed)*
2. **Phase 2:** Frontend foundation and UI *(Completed & refined)*
3. **Phase 3:** Backend and database *(Completed)*
4. **Phase 4:** Customer registration and QR tokens *(Completed)*
5. **Phase 5:** Live queue tracking *(Completed)*
6. **Phase 6:** Smart return-time prediction *(Completed)*
7. **Phase 7:** Physical return verification *(Completed — real mobile HTTPS camera check tracked under `ENV-002`)*
8. **Phase 8:** Staff and admin dashboards *(Completed)*
9. **Phase 9:** Testing and security *(Completed — real mobile HTTPS camera check `ENV-002` & live browser check `ENV-004` tracked for release)*
10. **Phase 10:** Production readiness tooling *(Completed locally)*
11. **Phase 11:** Turso / `@libsql/client` async database migration *(Completed locally — live Turso credentials pending)*
12. **Phase 12:** External cloud deployment (Turso + HTTPS/WSS host `PD-006`) & final verification *(Not Started — next)*

---

## Working With Any AI Coding IDE

Before starting any session in Antigravity, Cursor, VS Code, or another AI IDE, instruct the tool to read [AGENTS.md](AGENTS.md) and [project-management/HANDOFF.md](project-management/HANDOFF.md) first.
