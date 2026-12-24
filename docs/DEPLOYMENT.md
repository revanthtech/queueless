# QueueLess — Deployment & Production Operations Guide

> **Status:** Updated for **Phase 11 (`@libsql/client`)** — supports both local `file:local.db` and remote **Turso** (`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`). Live Turso provisioning & cloud hosting selection (**`PD-006` / `UA-010`**) remain pending before Phase 12 deployment.

---

## 1. Environment Matrix

| Environment | Purpose | Database | HTTPS / WSS Requirement |
| --- | --- | --- | --- |
| **Local Development** | Feature development & debugging | Local SQLite file (`server/data/queueless.sqlite`, gitignored) | HTTP on `localhost` works for camera testing; LAN mobile testing requires HTTPS tunnel/cert |
| **Staging** *(recommended)* | Pre-release verification & real-device QR testing | Isolated staging SQLite file | **Mandatory HTTPS + WSS** (required by browsers for `html5-qrcode`) |
| **Production** | Live establishment usage | Persistent-volume SQLite file with daily online backups | **Mandatory HTTPS + WSS** |

---

## 2. Production Deployment Topology (Single-Service Mode)

```text
Internet (HTTPS / WSS)
        │
        ▼
  Reverse Proxy / TLS Termination (HTTPS + WebSocket Upgrade + X-Forwarded-For/Proto)
        │
        ▼
  Single Node.js 24 Process (`server/src/server.js`)
        ├── `/api/v1/*`     → Express REST API (strict JSON CSP: `default-src 'none'`)
        ├── `/socket.io/*`  → Socket.IO real-time engine (WebSocket + polling fallback)
        ├── `/assets/*`     → Hashed Vite bundles (`immutable`, 1-year cache)
        └── `/*`            → `client/dist/index.html` SPA fallback (`no-cache`, SPA CSP)
                │
                ▼
         Persistent Disk Volume → SQLite DB file (+ `-wal` / `-shm` files)
```

### Critical SQLite Hosting Requirements
- **Persistent local disk is mandatory.** Do **not** deploy SQLite onto ephemeral serverless filesystems (redeploys/restarts will wipe queue data).
- Run a **single Node.js writer process** per SQLite database file. Do not horizontally auto-scale multiple server replicas against the same SQLite file.
- Store `DATABASE_PATH` **outside** the repository checkout (e.g., `/var/lib/queueless/queueless.sqlite`).

---

## 3. Production Installation, Build & Startup Commands

Requires **Node.js 24+** (for built-in `node:sqlite` including `backup()`).

```bash
# 1. Install locked dependencies
npm --prefix server ci --omit=dev
npm --prefix client ci

# 2. Build the React production bundle into client/dist
npm --prefix client run build

# 3. Run idempotent SQLite migrations
npm --prefix server run db:migrate

# 4. Start the production server (serves API + Socket.IO + client/dist)
NODE_ENV=production npm --prefix server start
```

> On Windows PowerShell where `npm.ps1` is blocked by execution policy (`ENV-005`), invoke `npm.cmd`.

---

## 4. Required & Optional Environment Variables

Copy `server/.env.example` to your server environment / host secret manager (**never commit real `.env` files**):

| Variable | Required in Prod | Default | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | Yes | `development` | Set to `production` to enable HSTS, `Secure` cookies, fail-fast checks, and static serving |
| `PORT` | No | `4000` | HTTP port bound by Express & Socket.IO |
| `DATABASE_URL` | Local dev | `file:local.db` | Local libSQL file URL (Windows paths normalized automatically) |
| `TURSO_DATABASE_URL` | **Prod (Turso)** | *(empty locally)* | Remote Turso libSQL URL (`libsql://<db>-<org>.turso.io`). Overrides `DATABASE_URL` |
| `TURSO_AUTH_TOKEN` | **Prod (Turso)** | *(empty locally)* | Turso auth token; startup **fails fast** in production if remote URL lacks token. Never log or expose |
| `DATABASE_PATH` | Legacy fallback | `./data/queueless.sqlite` | Ignored when `TURSO_DATABASE_URL` or `DATABASE_URL` is set |
| `CLIENT_ORIGIN` | **Yes** | *(none in prod)* | Comma-separated exact HTTPS origins allowed by CORS & CSRF Origin checks |
| `APP_PUBLIC_URL` | **Yes** | First `CLIENT_ORIGIN` | Base **`https://`** URL encoded inside printed QR codes (startup fails if non-HTTPS non-localhost unless `ALLOW_INSECURE_HTTP=true`) |
| `SERVE_CLIENT` | No | `true` in prod | Serve built React SPA from `client/dist` (`false` if frontend is hosted separately) |
| `CLIENT_DIST_DIR` | No | `../client/dist` | Custom absolute/relative path to built frontend bundle |
| `SESSION_COOKIE_NAME` | No | `ql_session` | `HttpOnly` session cookie name (3–40 safe chars) |
| `SESSION_TTL_HOURS` | No | `12` | Server-side SQLite session lifetime |
| `LOGIN_RATE_LIMIT_WINDOW_MS` | No | `900000` | Login throttle window (15 min) |
| `LOGIN_RATE_LIMIT_MAX_ATTEMPTS` | No | `10` | Per-IP+email attempts per window (IP-only spray limit is `max(5×, 25)`) |
| `TRUST_PROXY` | Behind proxy | `0` | Set to `1` behind a single reverse proxy so client IPs & HTTPS detection work accurately |
| `LOG_LEVEL` | No | `info` | `info`, `warn`, `error`, `debug`, or `silent` |
| `ALLOW_INSECURE_HTTP` | No | `false` | **Local smoke tests only.** Never enable in production (`html5-qrcode` requires HTTPS) |
| `SEED_*` | Bootstrap only | *(none)* | Used only by `npm --prefix server run db:seed`; remove immediately after initial admin setup and rotate passwords |

> **Security Note:** Never add secrets to `client/` (`VITE_*`). Everything in `client/dist` is public. QueueLess stores session tokens as SHA-256 hashes in SQLite (`sessions` table), so no separate JWT signing secret is required (`ADR-014`).

---

## 5. HTTPS, Security Headers & Reverse-Proxy Configuration

- **Camera access (`html5-qrcode`):** Mobile Chrome & Safari block `getUserMedia()` on insecure `http://` origins. Serve exclusively over valid TLS (`https://`).
- **Headers applied automatically by `server/src/middleware/securityHeaders.js`:**
  - `/api/*`: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`
  - Frontend SPA & assets: `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
  - Both: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Resource-Policy: same-site`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, and `Strict-Transport-Security: max-age=31536000; includeSubDomains` (production only).
- **Reverse-proxy checklist (e.g., Nginx / Caddy / managed TLS):**
  - Terminate TLS and redirect HTTP → HTTPS.
  - Forward `Host`, `X-Forwarded-For`, and `X-Forwarded-Proto: https`.
  - Forward WebSocket upgrade headers (`Upgrade $http_upgrade`, `Connection "upgrade"`) for `/socket.io/`.
  - Set proxy read/send timeouts ≥ `60s` to keep Socket.IO connections healthy.

---

## 6. SQLite Online Backup, Retention & Safe Restore Procedures

### 6.1 Online Backup (`node:sqlite` `backup()` API)
Safe to run **while the server is running** in WAL mode (never blindly `cp` a live WAL database):

```bash
# Default output: <DATABASE_DIR>/backups/queueless-backup-<timestamp>.sqlite
npm --prefix server run db:backup

# Explicit source & destination
node server/src/db/backup.js --source /var/lib/queueless/queueless.sqlite --out /var/backups/queueless/daily.sqlite
```

What `server/src/db/backup.js` guarantees:
1. Uses built-in `node:sqlite` `backup()` into a temporary sibling file (`*.tmp-*`).
2. Runs `PRAGMA integrity_check;` on the temp file before committing.
3. Prints JSON metadata including `sizeBytes`, `sha256`, and `integrity: "ok"`.
4. Atomically renames temp → final path and cleans up partial temp files on error.

### 6.2 Recommended Schedule & Retention
- **Daily automated backup** (cron / host scheduler) retained **30 days**.
- **Pre-deployment backup** taken manually before every release/migration.
- **Off-host copy:** Sync verified backups (encrypted at rest) off the primary VM/volume.
- **Monthly restore drill:** Restore a backup to a scratch path and confirm `PRAGMA integrity_check` returns `ok`.

### 6.3 Safe Restore Procedure
Stop the QueueLess server before overwriting the live database file.

```bash
# Restore to a fresh path (fails safely if target already exists)
node server/src/db/restore.js --from /var/backups/queueless/daily.sqlite --target /tmp/test-restore.sqlite

# Overwrite an existing database (requires --force AND automatically creates a *.pre-restore-*.sqlite safety copy)
node server/src/db/restore.js --from /var/backups/queueless/daily.sqlite --target /var/lib/queueless/queueless.sqlite --force
```

Safety guarantees enforced by `server/src/db/restore.js`:
- Rejects missing, unreadable, or corrupt backups (`PRAGMA integrity_check` must equal `ok`) **before** touching the target.
- Refuses to overwrite an existing DB unless `--force` is explicitly provided.
- Automatically snapshots the existing DB (`<target>.pre-restore-<timestamp>.sqlite`) via online backup before swapping.
- Stages to a sibling temp file, clears stale `-wal`/`-shm` sidecars right before atomic rename, verifies integrity after swap, and cleans up temp files on failure.

### 6.4 Migrating Local SQLite Data to Turso (`npm run db:sync`)
Safely transfers existing rows (dependency-ordered `INSERT OR IGNORE`, never overwrites existing records) and verifies row counts & indexes:

```bash
TURSO_DATABASE_URL=libsql://<your-db>.turso.io \
TURSO_AUTH_TOKEN=<your-token> \
node server/src/db/syncToTurso.js --from file:server/local.db
```

For remote **Turso** databases, rely on Turso managed backups and point-in-time recovery instead of local file-copy CLIs (`backup.js` / `restore.js` explicitly guard against remote URLs).

### 6.5 One-Time Production Bootstrap (`npm run db:bootstrap`)
Creates the initial establishment, default `queue_settings`, department, service, counter (`CLOSED`), and first `ADMIN` account atomically via CLI (no public `/setup` endpoint exists). Refuses to run if any `ADMIN` already exists:

```bash
# Interactive mode (password input is hidden; uses server/.env Turso config)
npm --prefix server run db:bootstrap
```

Or provide temporary `BOOTSTRAP_ESTABLISHMENT_NAME`, `BOOTSTRAP_ESTABLISHMENT_CATEGORY`, `BOOTSTRAP_TIMEZONE`, `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, and `BOOTSTRAP_ADMIN_PASSWORD` environment variables (remove them immediately after bootstrap).

---

## 7. Health Checks, Logging & Troubleshooting

- **Health endpoint:** `GET /api/v1/health` returns `200` with `{ "data": { "status": "ok", "database": "connected", "timestamp": "..." } }` when SQLite responds, or `503` if DB connectivity fails.
- **Logging:** Structured concise request logs (`requestLogger`) and safe error messages (`errorHandler`). Stack traces are never exposed to clients.
- **Common troubleshooting:**
  - *Startup exits with `CLIENT_ORIGIN must be explicitly configured`:* Set `CLIENT_ORIGIN` to the exact `https://` origin(s).
  - *Startup exits with `APP_PUBLIC_URL must use https://`:* Configure HTTPS URL for QR codes (do not use `ALLOW_INSECURE_HTTP` in real deployments).
  - *`403 CSRF_ORIGIN_REQUIRED` behind proxy:* Verify the reverse proxy preserves `Origin` header on state-changing requests.
  - *Mobile camera blocked (`html5-qrcode`):* Confirm valid HTTPS cert and that no upstream proxy strips `Permissions-Policy: camera=(self)`.
  - *Socket.IO stuck in `Reconnecting…`:* Confirm reverse proxy forwards `Upgrade` / `Connection: upgrade` headers for `/socket.io/`.

---

## 8. CI/CD & Pre-Deploy Verification

GitHub Actions workflow [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs automatically on pushes and PRs to `main` on **Node.js 24**:
1. `npm ci` in `server/` and `client/`
2. `npm run build` in `client/`
3. `npm test` in `server/` (all unit, security, concurrency, E2E, static-serving, and backup/restore tests)
4. `node tests/client/ssr-smoke.mjs` (18-route SSR render + strict role navigation isolation checks)

### Post-Deploy Smoke Test Checklist
- [ ] `GET /api/v1/health` returns `200` over HTTPS.
- [ ] `/` and deep route `/customer/token/trk_demo` return `200` HTML with SPA CSP.
- [ ] `/api/v1/unknown` returns JSON `404` (never HTML).
- [ ] Admin login sets `HttpOnly; Secure; SameSite=Lax` cookie.
- [ ] Real mobile phone (`ENV-002`, Android Chrome & iOS Safari) scans both Step 1 `REGISTRATION` and Step 2 `ARRIVAL_VERIFICATION` QR codes over HTTPS.
- [ ] Live Socket.IO updates show **`Live`** badge over `wss://`.
- [ ] Online backup CLI produces a verified snapshot (`integrity: "ok"`).

---

## 9. Rollback Procedure

1. Take a pre-rollback snapshot with `npm --prefix server run db:backup` (keep for forensic inspection).
2. Revert the server/client deployment to the previous verified Git commit/release tag and rebuild `client/dist`.
3. If a migration is incompatible with the previous version, restore the pre-deployment backup with `node server/src/db/restore.js --from <pre-deploy-backup> --target <DATABASE_PATH> --force`.
4. Restart the single Node.js process and verify `/api/v1/health`, Admin login, QR scan, and Socket.IO updates.
5. Record the incident and root cause in `project-management/KNOWN_ISSUES.md` and `project-management/DEVELOPMENT_LOG.md`.
