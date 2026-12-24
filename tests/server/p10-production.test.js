import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io as ioClient } from '../../client/node_modules/socket.io-client/build/esm/index.js';
import { loadConfig } from '../../server/src/config/env.js';
import { openDatabase as openLegacySqlite, closeDatabase as closeLegacySqlite } from '../../server/src/db/client.js';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from '../../server/src/db/migrate.js';
import { createOnlineBackup, verifySqliteIntegrity } from '../../server/src/db/backup.js';
import { restoreBackup } from '../../server/src/db/restore.js';
import { createHealthRepository } from '../../server/src/repositories/healthRepository.js';
import { createSocketServer } from '../../server/src/realtime/socketServer.js';
import { createApp } from '../../server/src/app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST_DIR = path.resolve(__dirname, '../../client/dist');

test('P10 Config: enforces HTTPS APP_PUBLIC_URL in production unless localhost or explicit opt-out', () => {
  assert.throws(
    () =>
      loadConfig({
        skipDotEnv: true,
        NODE_ENV: 'production',
        CLIENT_ORIGIN: 'http://queue.example.com',
        APP_PUBLIC_URL: 'http://queue.example.com',
      }),
    /https:\/\//i,
  );

  const prod = loadConfig({
    skipDotEnv: true,
    NODE_ENV: 'production',
    CLIENT_ORIGIN: 'https://queue.example.com',
    APP_PUBLIC_URL: 'https://queue.example.com',
  });
  assert.equal(prod.isProduction, true);
  assert.equal(prod.serveClient, true);
  assert.equal(prod.appPublicUrl, 'https://queue.example.com');

  const localProd = loadConfig({
    skipDotEnv: true,
    NODE_ENV: 'production',
    CLIENT_ORIGIN: 'http://localhost:4000',
    APP_PUBLIC_URL: 'http://localhost:4000',
  });
  assert.equal(localProd.serveClient, true);
  assert.equal(localProd.isProduction, true);
});

test('P10 Static Serving: serves built client/dist, SPA fallback, CSP split, API/Socket.IO isolation & asset 404', async () => {
  assert.ok(
    fs.existsSync(path.join(CLIENT_DIST_DIR, 'index.html')),
    'client/dist/index.html must exist (run npm --prefix client run build first)',
  );

  const config = loadConfig({
    skipDotEnv: true,
    NODE_ENV: 'production',
    CLIENT_ORIGIN: 'http://127.0.0.1:4000',
    APP_PUBLIC_URL: 'http://127.0.0.1:4000',
    DATABASE_PATH: ':memory:',
    SERVE_CLIENT: 'true',
    CLIENT_DIST_DIR,
    LOG_LEVEL: 'silent',
  });

  const db = await openLegacySqlite(':memory:');
  await runMigrations(db);
  const healthRepo = createHealthRepository(db);
  const app = createApp(config, { checkDb: () => healthRepo.ping() });
  const server = http.createServer(app);
  const realtime = createSocketServer({
    httpServer: server,
    config,
    authService: null,
    serviceRepo: null,
    tokenRepo: null,
    getCustomerTokenDto: null,
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  let socket = null;

  try {
    // Root serves built index.html with SPA CSP & no-cache
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    assert.match(rootRes.headers.get('content-type') || '', /text\/html/);
    assert.equal(rootRes.headers.get('cache-control'), 'no-cache');
    assert.match(rootRes.headers.get('content-security-policy') || '', /default-src 'self'/);
    assert.match(rootRes.headers.get('content-security-policy') || '', /wss:/);
    assert.match(rootRes.headers.get('permissions-policy') || '', /camera=\(self\)/);
    assert.match(rootRes.headers.get('strict-transport-security') || '', /max-age=31536000/);
    const rootHtml = await rootRes.text();
    assert.match(rootHtml, /QueueLess/);

    // Deep SPA routes return index.html (not 404)
    for (const spaRoute of ['/customer/token/trk_sample_token_123456', '/admin/qr-codes', '/staff/queue', '/login']) {
      const r = await fetch(`${baseUrl}${spaRoute}`);
      assert.equal(r.status, 200, `Expected SPA fallback 200 for ${spaRoute}`);
      assert.match(r.headers.get('content-type') || '', /text\/html/);
      await r.text();
    }

    // Hashed JS asset serves with immutable long-term caching
    const assetMatch = rootHtml.match(/\/assets\/[^"']+\.js/);
    assert.ok(assetMatch, 'Expected hashed JS asset reference in index.html');
    const assetRes = await fetch(`${baseUrl}${assetMatch[0]}`);
    assert.equal(assetRes.status, 200);
    assert.match(assetRes.headers.get('cache-control') || '', /immutable/);
    await assetRes.text();

    // Missing /assets/* returns 404 (never index.html)
    const missingAsset = await fetch(`${baseUrl}/assets/does-not-exist-12345.js`);
    assert.equal(missingAsset.status, 404);
    assert.doesNotMatch(missingAsset.headers.get('content-type') || '', /text\/html/);
    await missingAsset.text();

    // /api/v1/health returns JSON with strict API CSP
    const health = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'");
    const healthJson = await health.json();
    assert.equal(healthJson.data.status, 'ok');
    assert.equal(healthJson.data.database, 'connected');

    // Unknown /api/* route returns JSON 404 (never SPA HTML)
    const missingApi = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    assert.equal(missingApi.status, 404);
    assert.match(missingApi.headers.get('content-type') || '', /application\/json/);
    await missingApi.text();

    // Socket.IO connects cleanly alongside static serving
    socket = await new Promise((resolve, reject) => {
      const s = ioClient(baseUrl, { transports: ['websocket'], reconnection: false });
      s.once('connect', () => resolve(s));
      s.once('connect_error', reject);
    });
    assert.equal(socket.connected, true);

    // Express app WITHOUT Socket.IO attached still does not intercept /socket.io/* with index.html
    const bareApp = createApp(config, { checkDb: () => healthRepo.ping() });
    const bareServer = http.createServer(bareApp);
    await new Promise((resolve) => bareServer.listen(0, '127.0.0.1', resolve));
    try {
      const barePort = bareServer.address().port;
      const sioFallback = await fetch(`http://127.0.0.1:${barePort}/socket.io/nope`);
      assert.equal(sioFallback.status, 404);
      assert.match(sioFallback.headers.get('content-type') || '', /application\/json/);
      await sioFallback.text();
    } finally {
      bareServer.closeAllConnections?.();
      await new Promise((resolve) => bareServer.close(resolve));
    }
  } finally {
    if (socket) socket.close();
    server.closeAllConnections?.();
    await realtime.close();
    await new Promise((resolve) => server.close(resolve));
    closeLegacySqlite(db);
  }
});

test('P10 Backup & Restore: online WAL backup, integrity checks, overwrite safeguards & safety copy', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'queueless-p10-'));
  const liveDbPath = path.join(tmpDir, 'live.sqlite');
  const backupPath = path.join(tmpDir, 'backups', 'snap-1.sqlite');
  const corruptPath = path.join(tmpDir, 'corrupt.sqlite');
  const restoreNewPath = path.join(tmpDir, 'restored-new.sqlite');

  let liveDb = null;
  try {
    // Prepare WAL-mode local SQLite file (schema migrated via libSQL, then verified via node:sqlite online backup)
    const setupClient = await openLegacySqlite(':memory:');
    await runMigrations(setupClient);
    const tablesSql = await setupClient.all(
      "SELECT sql FROM sqlite_master WHERE type IN ('table', 'index') AND sql IS NOT NULL AND name NOT LIKE 'sqlite_%'",
    );
    closeLegacySqlite(setupClient);

    liveDb = new DatabaseSync(liveDbPath);
    liveDb.exec('PRAGMA journal_mode = WAL;');
    for (const row of tablesSql) {
      liveDb.exec(row.sql);
    }
    const nowIso = new Date().toISOString();
    liveDb
      .prepare("INSERT INTO schema_migrations (id, applied_at) VALUES ('001_initial_schema', ?)")
      .run(nowIso);
    liveDb
      .prepare(
        `INSERT INTO establishments (public_id, name, category, timezone, is_active, created_at, updated_at)
         VALUES ('est_p10', 'Backup Clinic', 'CLINIC', 'UTC', 1, ?, ?)`,
      )
      .run(nowIso, nowIso);

    // Online backup while WAL-mode liveDb handle is STILL OPEN
    const bk = await createOnlineBackup({
      sourcePath: liveDbPath,
      outputPath: backupPath,
      requireSchemaMigrations: true,
    });
    assert.equal(bk.integrity, 'ok');
    assert.equal(bk.hasSchemaMigrations, true);
    assert.ok(bk.sizeBytes > 0);
    assert.match(bk.sha256, /^[a-f0-9]{64}$/);
    const leftovers = fs.readdirSync(path.dirname(backupPath)).filter((f) => f.includes('.tmp-'));
    assert.equal(leftovers.length, 0);

    // Mutate live DB AFTER snapshot
    liveDb.prepare("UPDATE establishments SET name = 'Mutated Clinic' WHERE public_id = 'est_p10'").run();
    liveDb.close();
    liveDb = null;

    // Missing source backup fails cleanly without creating temp files
    await assert.rejects(
      () => createOnlineBackup({ sourcePath: path.join(tmpDir, 'missing.sqlite'), outputPath: path.join(tmpDir, 'x.sqlite') }),
      /does not exist/i,
    );

    // Corrupt backup rejected by restore without touching target
    fs.writeFileSync(corruptPath, 'definitely not a sqlite database file');
    await assert.rejects(
      () => restoreBackup({ backupPath: corruptPath, targetPath: liveDbPath, force: true }),
      /invalid or corrupt/i,
    );

    // Existing DB protected unless force: true
    await assert.rejects(
      () => restoreBackup({ backupPath, targetPath: liveDbPath, force: false }),
      /--force/i,
    );

    // Restore to fresh path succeeds and preserves original snapshot
    const freshRestore = await restoreBackup({
      backupPath,
      targetPath: restoreNewPath,
      requireSchemaMigrations: true,
    });
    assert.equal(freshRestore.integrity, 'ok');
    assert.equal(freshRestore.safetyBackupPath, null);
    const checkNew = new DatabaseSync(restoreNewPath);
    assert.equal(
      checkNew.prepare("SELECT name FROM establishments WHERE public_id = 'est_p10'").get().name,
      'Backup Clinic',
    );
    checkNew.close();

    // Forced overwrite creates timestamped pre-restore safety copy & restores original snapshot
    const forcedRestore = await restoreBackup({
      backupPath,
      targetPath: liveDbPath,
      force: true,
      requireSchemaMigrations: true,
    });
    assert.equal(forcedRestore.integrity, 'ok');
    assert.ok(forcedRestore.safetyBackupPath && fs.existsSync(forcedRestore.safetyBackupPath));
    assert.equal(verifySqliteIntegrity(forcedRestore.safetyBackupPath).ok, true);

    const checkLive = new DatabaseSync(liveDbPath);
    assert.equal(
      checkLive.prepare("SELECT name FROM establishments WHERE public_id = 'est_p10'").get().name,
      'Backup Clinic',
    );
    checkLive.close();

    const checkSafety = new DatabaseSync(forcedRestore.safetyBackupPath);
    assert.equal(
      checkSafety.prepare("SELECT name FROM establishments WHERE public_id = 'est_p10'").get().name,
      'Mutated Clinic',
    );
    checkSafety.close();
  } finally {
    if (liveDb) liveDb.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } catch {}
  }
});
