# QueueLess — Technical Decisions (ADR Log)

This document records approved technology choices and foundational architecture decisions in concise ADR (Architecture Decision Record) format. Changes require explicit user approval and a new/updated ADR.

---

## ADR-001: React + JavaScript for Frontend
- **Status:** Accepted (Approved Stack)
- **Context:** QueueLess needs a responsive mobile-first customer web app plus interactive real-time Staff and Admin dashboards without forcing users to install native apps.
- **Decision:** Use **React** with **JavaScript** (no TypeScript migration or Next.js/meta-framework unless separately approved).
- **Rationale:** Widely supported across AI coding IDEs and contributors, component-driven for reusable queue cards/modals, fast onboarding, zero extra framework overhead.
- **Consequences:** Validate API payloads carefully at runtime and keep JSDoc/clear prop naming to maintain readability without static TypeScript types.
- **Build-Tooling Decision:** Approved in Phase 2 — see **ADR-012** (Vite + React Router + Tailwind CSS v4 + Lucide React + npm).

## ADR-002: Tailwind CSS for Styling
- **Status:** Accepted (Approved Stack)
- **Context:** Need a clean, consistent, accessible, responsive design system across mobile customer screens, tablet staff desks, and desktop admin analytics.
- **Decision:** Use **Tailwind CSS**.
- **Rationale:** Utility-first classes accelerate responsive mobile-first styling, enforce consistent spacing/color tokens, simplify print styling for QR posters, and avoid extra component-library lock-in.
- **Consequences:** Maintain discipline by extracting repeated UI primitives into reusable React components and following `docs/UI_UX_GUIDELINES.md`.

## ADR-003: Node.js + Express.js for Backend
- **Status:** Accepted (Approved Stack)
- **Context:** Need a lightweight, JavaScript-unified REST API and real-time host capable of running prediction calculations, QR validation, auth/RBAC, and Socket.IO cleanly.
- **Decision:** Use **Node.js** with **Express.js**.
- **Rationale:** Same language as frontend (reduces context switching), mature middleware ecosystem, straightforward layered architecture (routes → controllers → services → repositories).
- **Consequences:** Keep Express controllers thin; enforce explicit input validation, centralized error handling, and security headers before deployment.

## ADR-004: SQLite as Primary Database
- **Status:** Accepted (Approved Stack)
- **Context:** Early- and mid-stage deployment needs a zero-cost, self-contained relational database with strong transactional integrity and simple backups.
- **Decision:** Use **SQLite** with `PRAGMA foreign_keys = ON`, `WAL` mode, and `BEGIN IMMEDIATE` transactions for atomic token numbering and queue mutations.
- **Rationale:** Zero external DB infrastructure/cost, reliable ACID transactions, easy local testing, great fit for single-server establishments.
- **Trade-offs / Consequences:** Single-writer concurrency model; not designed for multi-region horizontally scaled write clusters without a future approved migration. Mitigated by keeping SQL queries isolated inside repository modules and avoiding long-held transactions.

## ADR-005: Socket.IO for Real-Time Updates
- **Status:** Accepted (Approved Stack)
- **Context:** Customers tracking queues remotely and staff consoles must reflect queue changes, arrival verifications, delays, and priority updates promptly.
- **Decision:** Use **Socket.IO** paired with REST API hydration.
- **Rationale:** Built-in room scoping, automatic reconnection, and fallback to HTTP long-polling on restrictive hospital/mobile networks.
- **Consequences:** Always emit Socket.IO events **after** SQLite transaction commit. Treat Socket.IO as a push accelerator; REST remains the authoritative source of truth on load/reconnect.

## ADR-006: `html5-qrcode` for In-Browser QR Scanning
- **Status:** Accepted (Approved Stack)
- **Context:** Dual-QR registration and arrival verification must work directly in mobile web browsers without native apps.
- **Decision:** Use **`html5-qrcode`**.
- **Rationale:** Established open-source library supporting mobile rear cameras directly in browser contexts.
- **Consequences:** Production **must** serve over HTTPS (required by browsers for camera access). Always provide clear permission-denied instructions and fallback options (native camera URL open / staff-assisted flow).

## ADR-007: Git + GitHub for Version Control
- **Status:** Accepted (Approved Stack)
- **Context:** Long-term maintainability and collaboration across environments/AI IDEs.
- **Decision:** Use **Git** and **GitHub** with `.gitignore` strictly blocking secrets, `.env` files, `node_modules/`, build outputs, and SQLite DB files.

## ADR-008: Estimated Return Windows (Never Exact Wait Times)
- **Status:** Accepted (Core Domain Decision)
- **Context:** Real-world service times vary unpredictably due to complex cases, delays, and emergencies. Promising exact wait times erodes customer trust and causes crowding/disputes.
- **Decision:** Always compute, store, return, and display an **estimated return window** (`estimated_return_window_start` to `estimated_return_window_end`) with uncertainty spread and optional travel-time buffer.
- **Rationale:** Honest communication lowers anxiety, improves window hit-rate, and aligns customer arrival expectations with real operations.

## ADR-009: Dual-QR Verification Model (`REGISTRATION` vs `ARRIVAL_VERIFICATION`)
- **Status:** Accepted (Core Security & Workflow Decision)
- **Context:** A single QR code cannot reliably prove both initial physical presence and return physical presence before service.
- **Decision:** Issue distinct, rotatable QR codes tagged with `qr_type` (`REGISTRATION` vs `ARRIVAL_VERIFICATION`), validated strictly server-side with establishment matching.
- **Rationale:** Eliminates remote queue stuffing and confirms returning customers are actually on-site before staff calls them.

## ADR-010: Monorepo Directory Structure (`client/`, `server/`, `tests/`, `docs/`, `project-management/`)
- **Status:** Accepted
- **Context:** Project must be cleanly organized and portable across Antigravity, Cursor, VS Code, and other AI coding IDEs without relying on chat history or IDE-specific rules.
- **Decision:** Keep frontend (`client/`), backend (`server/`), tests (`tests/`), documentation (`docs/`), and tracking/handoff (`project-management/`) in one repository anchored by root `AGENTS.md`.
- **Rationale:** Single source of truth, atomic commits spanning docs + code + tests, straightforward cross-IDE handoff.

## ADR-011: Strict No-Unapproved-Dependencies / No-Paid-Services Policy
- **Status:** Accepted
- **Context:** Keep QueueLess lean, maintainable, transparent, and cost-controlled.
- **Decision:** No extra frameworks, ORMs, state libraries, CSS frameworks, paid SMS/email/push providers, or paid cloud AI APIs may be added without explicit user approval and an ADR entry.

## ADR-012: Phase 2 Frontend Tooling (Vite, React Router, Tailwind CSS v4, Lucide React, npm)
- **Status:** Accepted (Phase 2 Approved Stack)
- **Context:** Phase 2 requires initializing the React + JavaScript + Tailwind CSS frontend inside `client/` with routing, clean iconography, and fast local development/build tooling — without TypeScript, Next.js, or heavy UI component libraries.
- **Decision:**
  - **Build tool:** Vite (`^6.3.5`) with `@vitejs/plugin-react` (`^4.4.1`)
  - **Routing:** React Router (`react-router-dom` `^7.6.0`)
  - **Styling:** Tailwind CSS v4 (`tailwindcss` `^4.1.7`) via the official `@tailwindcss/vite` (`^4.1.7`) plugin (no legacy `tailwind.config.js` required; design tokens live in `client/src/styles/index.css` using `@theme`)
  - **Icons:** Lucide React (`lucide-react` `^0.511.0`)
  - **Package manager:** `npm` (using `npm.cmd` in Windows PowerShell where script execution policies restrict `npm.ps1`)
- **Rationale:** Official minimal integration, fast HMR, native ESM, accessible SVG icons tree-shaken cleanly, zero unapproved UI frameworks or state managers.
- **Consequences:** All frontend routes live under `client/src/routes/AppRoutes.jsx`; Phase 2 uses clearly marked static demo fixtures in `client/src/services/demoData.js` (zero fake API calls).

## ADR-013: SQLite Driver — Built-In `node:sqlite` (`DatabaseSync`)
- **Status:** Accepted (Phase 3 Approved Decision — resolves `PD-002`)
- **Context:** Phase 3 needs a reliable synchronous SQLite adapter on Node.js `v24.15.0` supporting `PRAGMA foreign_keys = ON`, `WAL`, `busy_timeout`, prepared statements, and short `BEGIN IMMEDIATE` transactions without introducing native Windows build friction.
- **Decision:** Use Node's built-in **`node:sqlite` (`DatabaseSync`)**, isolated behind `server/src/db/client.js` and repository modules under `server/src/repositories/`.
- **Rationale:** Zero extra npm dependencies, zero `node-gyp`/C++ compilation risk on Windows, clean synchronous transaction handling, and verified availability in Node `v24.15.0` (`DatabaseSync`, `StatementSync`, `Session`, `constants`, `backup`).
- **Trade-offs / Consequences:** Tied to Node.js `22.5+` / `24+`. Wrapping access strictly in `db/client.js` and repositories keeps a future switch to `better-sqlite3` localized if an older host runtime is ever required.

## ADR-014: Staff/Admin Auth — `HttpOnly` SQLite Cookie Sessions + `node:crypto` `scrypt`
- **Status:** Accepted (Phase 3 Approved Decision — resolves `PD-003`)
- **Context:** Staff and Admin endpoints require strong authentication, immediate session revocation on logout/deactivation, resistance to XSS token theft, and minimal dependencies.
- **Decision:**
  - **Session transport:** Server-side sessions persisted in SQLite (`sessions` table storing **SHA-256 hash** of a 32-byte cryptographically random token, expiry timestamp, `user_id`, never plaintext tokens). Sent via `HttpOnly`, `SameSite=Lax` cookie (`Secure` enabled in production).
  - **Password hashing:** Built-in `node:crypto` **`scrypt`** with per-user random 16-byte salt, explicit OWASP-aligned cost parameters (`N=16384, r=8, p=1`), and verification via `crypto.timingSafeEqual`.
  - **Hardening:** Login rate limiting, sliding/bounded session expiry, strict `Origin` check (CSRF protection on state-changing requests), and safe generic auth error messages.
- **Rationale:** Immediate revocation, zero third-party auth/JWT/native-addon dependencies, clean integration with both REST and future Socket.IO handshakes.

## ADR-015: Single-Establishment Scoping per Staff/Admin in v1
- **Status:** Accepted (Phase 3 Approved Decision — resolves `UA-006`)
- **Context:** The schema retains `establishment_id` on every operational entity for long-term extensibility, while v1 needs clear authorization boundaries without unnecessary multi-tenant UI complexity.
- **Decision:** In v1, every `STAFF` and `ADMIN` account is scoped to a single non-null `establishment_id` enforced on every protected API query/mutation and future Socket.IO room join. Retain `establishment_id` across all tables so multi-establishment support remains possible later.

## ADR-016: QR Generation (`qrcode`) and Scanning (`html5-qrcode`)
- **Status:** Accepted (Phase 4 Approved Decision — resolves `PD-004` / `UA-004`)
- **Context:** QueueLess requires dual physical QR codes (`REGISTRATION` vs `ARRIVAL_VERIFICATION`) that carry zero personal information, passwords, session tokens, or internal sequential database IDs. `html5-qrcode` covers camera scanning only.
- **Decision:**
  - **Generation (`server/`):** Install open-source **`qrcode`** to render opaque QR URLs/tokens as **SVG** or **data URL** images cleanly for Admin posters and API output.
  - **Scanning (`client/`):** Install approved **`html5-qrcode`** for mobile-first in-browser QR scanning with clear permission handling and manual fallback code input.
- **Security Consequences:** QR payloads encode only opaque high-entropy `qr_token` strings (or public URLs containing them). A successful client scan is never trusted as proof of registration or arrival without server-side validation (`qr_type`, active/revoked, expiry, establishment match, and token status).

## ADR-017: Automated Testing Runner — Built-In `node:test` & `node:assert`
- **Status:** Accepted (Phase 9 — resolves `PD-005` / `UA-009`)
- **Context:** Phase 9 requires reliable unit, integration, concurrency, security, Socket.IO, and full E2E API test execution without introducing unapproved frameworks or extra npm dependencies.
- **Decision:** Standardize backend, security, concurrency, and Socket.IO E2E tests on Node's built-in **`node:test`** and **`node:assert/strict`**, paired with ephemeral in-memory SQLite databases (`:memory:`) and real HTTP + `socket.io-client` servers. Use Vite SSR smoke scripts for route-render and role-isolation checks.
- **Trade-offs / Consequences:** Zero extra test dependencies and fast deterministic runs (`45/45` passing in `11.0s`). Automated browser/pixel E2E remains unexecuted on this host while `DevToolsActivePort` is unavailable (`ENV-004`), and real mobile camera scanning over HTTPS remains a manual release check (`ENV-002`).

## ADR-018: Unified Async Database Layer — `@libsql/client` (Local SQLite & Turso)
- **Status:** Accepted (Phase 11 — supersedes `ADR-013` runtime driver while keeping SQLite schema & single-repo design)
- **Context:** Deploying QueueLess to serverless/managed Node hosts without persistent local disks requires a remote SQLite-compatible database (Turso) while preserving zero-cost, zero-credential local development (`file:local.db`).
- **Decision:** Install **`@libsql/client`** (`0` vulnerabilities) and migrate all repositories, services, controllers, auth middleware, Socket.IO handlers, migrations, and seeding to a single async/await implementation supporting both `file:local.db` (local) and `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` (production Turso).
- **Concurrency Strategy:** Explicit `client.transaction('write')` with rollback & transient-conflict retries across all multi-step mutations (`token` numbering, `register`, `Call Next`, state transitions, arrival verify, priority elevation, QR rotation). Local single-connection libSQL clients serialize operations through a single FIFO `opChain` to eliminate `TRANSACTION_ACTIVE`/`SQLITE_BUSY` races (`50/50` concurrent registrations in `192ms`).
- **Local Backup Utilities:** `server/src/db/backup.js` and `restore.js` remain available strictly for local file-backed SQLite databases; remote Turso deployments use Turso managed backups/point-in-time recovery. `server/src/db/syncToTurso.js` safely transfers existing local SQLite data into Turso with row-count and index verification.

## Pending Decisions (Require Approval Before Relevant Phase)
- **PD-001:** ~~Frontend bundler/scaffolding tool (e.g., Vite) for Phase 2.~~ **Resolved by ADR-012.**
- **PD-002:** ~~SQLite Node.js driver (`better-sqlite3` vs `sqlite3` vs Node built-in `node:sqlite`) for Phase 3.~~ **Resolved by ADR-013.**
- **PD-003:** ~~Authentication mechanism (`HttpOnly` session cookies vs JWT) and password hashing library (`bcrypt`/`argon2`/Node `crypto.scrypt`) for Phase 3.~~ **Resolved by ADR-014.**
- **PD-004:** ~~QR code *generation* approach for Admin printable posters (e.g., lightweight open-source package vs client canvas/SVG) for Phase 4/8.~~ **Resolved by ADR-016.**
- **PD-005:** ~~Automated test runner(s) (`node:test` built-in vs additional JS testing libraries) for Phase 9.~~ **Resolved by ADR-017.**
- **PD-006:** Hosting platform / cloud environment for Phase 10.
