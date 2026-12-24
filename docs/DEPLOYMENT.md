# QueueLess — Deployment & Environment Plan

> **Status:** Planned deployment guide (Phase 1). No deployment has been started and **no hosting provider or paid service has been selected**. Provider selection requires explicit approval before Phase 10.

---

## 1. Environment Matrix

| Environment | Purpose | Database | HTTPS Requirement |
| --- | --- | --- | --- |
| **Local Development** | Feature development & debugging | Local SQLite file (gitignored) | HTTP on `localhost` works for camera testing; LAN mobile testing requires HTTPS tunnel/cert |
| **Staging** *(optional)* | Pre-release verification & real-device QR testing | Isolated staging SQLite file | **Mandatory HTTPS** (required by browsers for `html5-qrcode`) |
| **Production** | Live establishment usage | Persistent-volume SQLite file with automated backups | **Mandatory HTTPS** + WebSocket (`wss://`) |

---

## 2. Planned Deployment Topology

```text
Internet (HTTPS / WSS)
        │
        ▼
  Reverse Proxy / TLS Termination (handles HTTPS + WebSocket upgrade)
        │
        ├── Static React Build (`client/dist` or served by Express in single-service mode)
        └── Node.js + Express.js + Socket.IO Server (`server/`, single instance)
                │
                ▼
         Persistent Disk Volume → SQLite DB file (+ WAL/SHM files)
```

### Critical SQLite Hosting Requirement
- The production host **must** provide a **persistent local disk** (ephemeral serverless filesystems will wipe the SQLite database on restart/redeploy).
- Run a **single writer Node.js process** against the SQLite file (avoid multi-instance auto-scaling on SQLite unless an approved database migration occurs later).

---

## 3. Environment Variables Contract (Names Only — Never Commit Real Values)

A `.env.example` template with dummy placeholders will be created in Phase 3. Real `.env` files are strictly blocked by `.gitignore`.

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NODE_ENV` | Server | `development`, `test`, or `production` |
| `PORT` | Server | HTTP listening port (e.g., `4000`) |
| `DATABASE_PATH` | Server | Filesystem path to SQLite DB (outside repo root in prod) |
| `CLIENT_ORIGIN` | Server | Allowed CORS origin(s) for REST and Socket.IO |
| `APP_PUBLIC_URL` | Server | Base HTTPS URL encoded inside printed QR codes |
| `SESSION_SECRET` | Server | High-entropy random secret for signing sessions/tokens |
| `INITIAL_ADMIN_EMAIL` | Server (bootstrap only) | Seeded first admin login (remove/rotate after setup) |
| `INITIAL_ADMIN_PASSWORD` | Server (bootstrap only) | Seeded first admin password (rotate immediately after first login) |
| `LOG_LEVEL` | Server | `info`, `warn`, `error`, `debug` |
| `RATE_LIMIT_WINDOW_MS` | Server | Rate-limit window configuration |
| `RATE_LIMIT_MAX_REQUESTS` | Server | Rate-limit threshold per window |
| `VITE_API_BASE_URL` *(or chosen bundler prefix)* | Client (build-time) | Public backend API base URL (never put secrets in client env!) |
| `VITE_SOCKET_URL` *(or chosen bundler prefix)* | Client (build-time) | Public Socket.IO server URL |

> **Security Rule:** Never prefix secrets with client-exposed prefixes (`VITE_`, `REACT_APP_`, etc.). Anything shipped to `client/` is public.

---

## 4. Camera / HTTPS Requirement (`html5-qrcode`)

Mobile browsers (Chrome on Android, Safari on iOS) **block camera access** on insecure `http://` origins (except `localhost`). Therefore:
- Production and remote mobile testing **must** use valid TLS/HTTPS certificates.
- Confirm `Permissions-Policy` HTTP headers do **not** accidentally block `camera=(self)`.

---

## 5. Reverse Proxy & Socket.IO Requirements

If deployed behind a reverse proxy (e.g., Nginx or platform load balancer):
- Enable WebSocket upgrade headers (`Upgrade`, `Connection "upgrade"`).
- Set reasonable read/send timeouts so idle real-time sockets stay healthy.
- Configure `trust proxy` correctly in Express so rate limiting and secure cookies detect client IPs and HTTPS accurately.

---

## 6. SQLite Backup & Restore Plan

- **Backup:** Perform scheduled online backups using SQLite's safe backup API or `sqlite3 <db> ".backup <dest>"` (do **not** blindly copy a live DB file mid-write without handling WAL).
- **Frequency:** Daily automated snapshot minimum + pre-deployment manual snapshot before schema migrations.
- **Retention & Off-site Copy:** Store encrypted backups separately from the live server volume (exact destination pending hosting decision).
- **Restore Drill:** Periodically verify backups can be opened cleanly with `PRAGMA integrity_check;`.

---

## 7. Security Hardening Checklist (Pre-Phase 10 Go-Live)

- [ ] Strong unique `SESSION_SECRET` set via host secret manager.
- [ ] HTTPS enforced (HTTP → HTTPS redirect).
- [ ] Strict CORS allowlist matching `CLIENT_ORIGIN` (no `*` with credentials).
- [ ] Security headers configured (CSP permitting self + camera + WSS, X-Content-Type-Options, frame protections).
- [ ] Rate limits verified on login, QR registration, and tracking endpoints.
- [ ] Stack traces disabled in production error responses.
- [ ] Initial bootstrap admin credentials rotated or removed.
- [ ] Database file not reachable via static file serving.
- [ ] Dependencies audited with zero known critical vulnerabilities.

---

## 8. CI/CD Outline (Future — GitHub)

Once code & tests exist:
1. Pull request / push runs install, lint (if approved), unit/integration tests against ephemeral SQLite, and client production build.
2. Deployment happens only after green checks + manual confirmation/release tag.
3. Post-deploy smoke test checks `/api/v1/health`, QR validation, Socket.IO connection, and HTTPS camera access.

---

## 9. Rollback Procedure

1. Stop or switch traffic back to the previous application build/commit.
2. If a database migration is incompatible with the previous version, restore the pre-deployment SQLite snapshot (keeping a copy of the current DB for forensic analysis).
3. Verify `/api/v1/health`, live queue read, and real-time broadcasts.
4. Record the incident and findings in `project-management/KNOWN_ISSUES.md` and `DEVELOPMENT_LOG.md`.
