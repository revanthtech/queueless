# QueueLess — Session Handoff

> Update this file at the end of **every** work session. Any AI coding IDE (Antigravity, Cursor, VS Code, etc.) or human developer must read `AGENTS.md` and this file first to resume seamlessly without chat history.

---

## 1. Current Development Phase
- **Phase 3: Backend and database** — **Completed** (`P3-01` through `P3-04` done, verified, committed & pushed)
- **Next Phase:** Phase 4: Customer registration and QR tokens (**Not Started** — awaiting `PD-004` QR generation decision)

---

## 2. Last Completed Task
- **P3-04 (and Phase 3 complete):** Implemented `node:crypto` `scrypt` password hashing, `HttpOnly` SQLite cookie sessions (SHA-256 hashed tokens only), expiry pruning, login rate limiting (`429` + `Retry-After`), RBAC (`STAFF`, `ADMIN`) & single-establishment scoping middleware (`ADR-015`), `/api/v1/auth/{login,logout,me}`, opt-in idempotent `db/seed.js`, and `tests/server/p3-04-auth.test.js`. All `19/19` server tests and frontend build passed.

---

## 3. Current Task
- None active (Phase 3 is complete and paused cleanly before Phase 4).

---

## 4. Pending Tasks
- **Before Phase 4:** Confirm **`PD-004`** (QR code *generation* approach for printable posters; `html5-qrcode` handles scanning) and confirm permission to install `html5-qrcode` in `client/`.
- **Phase 4 tasks (`P4-01`–`P4-05`):** `REGISTRATION` QR validation API, atomic daily token sequence & idempotent token issuance, `html5-qrcode` scanner UI with camera fallback, and real digital token card view.
- **Optional visual check (`ENV-004`):** Live browser spot-check of refined Phase 2 frontend at `390px`, `768px`, and `1280px`.

---

## 5. Known Issues & Remaining Demo Placeholders
- **`ENV-004`:** Automated Chrome browser QA unavailable (`DevToolsActivePort` missing). Live visual/click re-check of refined Phase 2 UI at `390px`/`768px`/`1280px` is recommended.
- **`ENV-005`:** PowerShell execution policy blocks `npm.ps1` — use `npm.cmd`.
- **Intentional frontend demo placeholders (until Phases 4–8 wire APIs):**
  - QR camera scanning (`html5-qrcode`) — Phases 4 & 7
  - Saved travel-time buffer updates & Socket.IO live tracking — Phases 5 & 6
  - Staff `Call next`, `Post delay`, counter status toggles, priority elevation — Phase 8
  - Admin establishment CRUD & live analytics charts — Phase 8
- Unresolved decisions (`UA-004`, `UA-005`, `UA-007`–`UA-012`) remain tracked in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

---

## 6. Files Changed (Phase 3 Summary)
- **P3-01:** `docs/TECHNICAL_DECISIONS.md` (`ADR-013`–`ADR-015`), `docs/DATABASE_DESIGN.md` (`sessions` table), `docs/API_DOCUMENTATION.md`, `KNOWN_ISSUES.md`
- **P3-02:** `server/package.json`, `server/package-lock.json`, `server/.env.example`, `server/src/{server,app}.js`, `server/src/config/env.js`, `server/src/utils/AppError.js`, `server/src/middleware/{securityHeaders,cors,csrfOriginCheck,requestLogger,errorHandler}.js`, `server/src/controllers/healthController.js`, `server/src/routes/{healthRoutes,index}.js`, `tests/server/p3-02-health.test.js`
- **P3-03:** `server/src/db/{client,migrate}.js`, `server/src/repositories/{health,establishment,user,session}Repository.js`, `tests/server/p3-03-database.test.js`
- **P3-04:** `server/src/services/{password,auth}Service.js`, `server/src/utils/cookies.js`, `server/src/middleware/{rateLimit,auth}.js`, `server/src/controllers/authController.js`, `server/src/routes/authRoutes.js`, `server/src/db/seed.js`, `tests/server/p3-04-auth.test.js`
- **Docs updated:** `AGENTS.md`, `README.md`, `CHANGELOG.md`, `docs/TESTING.md`, `project-management/{MASTER_PLAN,TASK_TRACKER,DEVELOPMENT_LOG,HANDOFF}.md`

---

## 7. Tests Performed
- `npm.cmd --prefix server test` (`node:test`) — **19/19 passed** (`3107.09ms`) covering health `200`/`503`, security headers, CORS, CSRF, JSON/error hygiene, config fail-fast, 14 domain tables + idempotent migrations, FK/CHECK constraints, transaction commit/rollback, unique daily token sequence, `sessions` cascade delete, `scrypt` hashing, cookie session lifecycle (`login` → `me` → hashed DB token → `logout` → `401`), session expiry pruning, generic `401` responses, login rate limit `429`, RBAC & single-establishment scope (`401`/`403`), and production `Secure` cookie flag.
- `npm.cmd --prefix server run db:migrate` — Verified idempotent file-backed SQLite migration (`001_initial_schema`).
- `seedDatabase` inline test — Verified placeholder password rejection and idempotency (2 unique users, single establishment).
- `npm.cmd --prefix client run build` — **Passed** (`6.44s`, `1669` modules).

---

## 8. Exact Next Action
1. Confirm **`PD-004`** (QR code *generation* approach for Admin printable posters) and approve installing `html5-qrcode` in `client/`.
2. Read `AGENTS.md`, `docs/FEATURE_SPECIFICATIONS.md` (`F-01`, `F-02`), `docs/DATABASE_DESIGN.md`, and `docs/API_DOCUMENTATION.md`.
3. Begin **Phase 4 (`P4-02` / `P4-03`)** — `REGISTRATION` QR validation API and atomic daily token sequence issuance (`BEGIN IMMEDIATE`).
