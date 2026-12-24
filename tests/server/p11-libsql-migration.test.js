import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, maskDatabaseUrl, normalizeDatabaseUrl, isRemoteDatabaseUrl } from '../../server/src/config/env.js';
import { openDatabase, runInTransaction, closeDatabase } from '../../server/src/db/client.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { seedDatabase } from '../../server/src/db/seed.js';
import { syncDatabaseData, TABLE_TRANSFER_ORDER } from '../../server/src/db/syncToTurso.js';
import { createEstablishmentRepository } from '../../server/src/repositories/establishmentRepository.js';
import { createQrRepository } from '../../server/src/repositories/qrRepository.js';
import { createServiceRepository } from '../../server/src/repositories/serviceRepository.js';
import { createTokenRepository } from '../../server/src/repositories/tokenRepository.js';
import { createQrService } from '../../server/src/services/qrService.js';
import { createQueueService } from '../../server/src/services/queueService.js';

test('P11 Config: local file:local.db default, Windows path normalization, Turso prod guard & credential masking', () => {
  const devCfg = loadConfig({ skipDotEnv: true, NODE_ENV: 'development', TURSO_DATABASE_URL: '', DATABASE_URL: '', DATABASE_PATH: '' });
  assert.equal(devCfg.isRemoteDatabase, false);
  assert.match(devCfg.databaseUrl, /^file:.*local\.db$/);

  assert.equal(isRemoteDatabaseUrl('libsql://queueless-prod.turso.io'), true);
  assert.equal(isRemoteDatabaseUrl('https://queueless-prod.turso.io'), true);
  assert.equal(isRemoteDatabaseUrl('file:local.db'), false);
  assert.equal(normalizeDatabaseUrl('file:C:\\tmp\\local.db'), 'file:C:/tmp/local.db');
  assert.equal(maskDatabaseUrl('libsql://db.turso.io?authToken=supersecret'), 'libsql://db.turso.io');

  // Production remote Turso requires TURSO_AUTH_TOKEN
  assert.throws(
    () =>
      loadConfig({
        skipDotEnv: true,
        NODE_ENV: 'production',
        CLIENT_ORIGIN: 'https://queueless.example',
        APP_PUBLIC_URL: 'https://queueless.example',
        TURSO_DATABASE_URL: 'libsql://queueless-prod.turso.io',
        TURSO_AUTH_TOKEN: '',
      }),
    /TURSO_AUTH_TOKEN/i,
  );

  const prodTurso = loadConfig({
    skipDotEnv: true,
    NODE_ENV: 'production',
    CLIENT_ORIGIN: 'https://queueless.example',
    APP_PUBLIC_URL: 'https://queueless.example',
    TURSO_DATABASE_URL: 'libsql://queueless-prod.turso.io',
    TURSO_AUTH_TOKEN: 'dummy-token-value-for-config-test',
  });
  assert.equal(prodTurso.isRemoteDatabase, true);
  assert.equal(prodTurso.maskedDatabaseUrl, 'libsql://queueless-prod.turso.io');
});

test('P11 Local file:local.db persistence, foreign keys, async helpers & atomic rollback', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'queueless-p11-local-'));
  const dbFile = path.join(tmpDir, 'local.db');
  let db = null;
  try {
    db = await openDatabase(`file:${dbFile}`);
    await db.verifyForeignKeys();
    const applied = await runMigrations(db);
    assert.deepEqual(applied, ['001_initial_schema']);
    assert.deepEqual(await runMigrations(db), []);

    // Seed idempotently twice
    const seed1 = await seedDatabase(db, {
      establishmentName: 'Local Test Clinic',
      adminEmail: 'adm@local.test',
      adminPassword: 'StrongLocalPassword1!',
      staffEmail: 'stf@local.test',
      staffPassword: 'StrongLocalPassword2!',
    });
    const seed2 = await seedDatabase(db, {
      establishmentName: 'Local Test Clinic',
      adminEmail: 'adm@local.test',
      adminPassword: 'StrongLocalPassword1!',
      staffEmail: 'stf@local.test',
      staffPassword: 'StrongLocalPassword2!',
    });
    assert.equal(seed1.establishmentPublicId, seed2.establishmentPublicId);

    // Rollback inside explicit libSQL write transaction leaves zero partial state
    await assert.rejects(
      () =>
        runInTransaction(db, async (tx) => {
          await tx.run(
            "INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (1, 'Ghost Dept', '2026-12-24T00:00:00.000Z', '2026-12-24T00:00:00.000Z')",
          );
          throw new Error('force rollback');
        }),
      /force rollback/,
    );
    assert.equal(await db.get("SELECT id FROM departments WHERE name = 'Ghost Dept'"), null);

    // Reopen persisted file:local.db and confirm data survived close/reopen
    closeDatabase(db);
    db = await openDatabase(`file:${dbFile}`);
    const est = await createEstablishmentRepository(db).findByName('Local Test Clinic');
    assert.ok(est);
    assert.equal(est.name, 'Local Test Clinic');
  } finally {
    if (db) closeDatabase(db);
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } catch {}
  }
});

test('P11 syncDatabaseData safely transfers local SQLite data to target libSQL DB without overwriting & verifies indexes/counts', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'queueless-p11-sync-'));
  const srcPath = path.join(tmpDir, 'source.db');
  const tgtPath = path.join(tmpDir, 'target-turso-sim.db');
  let srcDb = null;
  let tgtDb = null;
  try {
    srcDb = await openDatabase(`file:${srcPath}`);
    await runMigrations(srcDb);
    await seedDatabase(srcDb, {
      establishmentName: 'Sync Clinic',
      adminEmail: 'sync.admin@local.test',
      adminPassword: 'SyncPassword!2026',
      staffEmail: 'sync.staff@local.test',
      staffPassword: 'SyncPassword!2026',
    });

    const est = await createEstablishmentRepository(srcDb).findByName('Sync Clinic');
    const svc = await srcDb.get('SELECT id FROM services LIMIT 1');
    const qrRepo = createQrRepository(srcDb);
    const serviceRepo = createServiceRepository(srcDb);
    const tokenRepo = createTokenRepository(srcDb);
    const nowIso = new Date().toISOString();
    const regQr = await qrRepo.create({
      establishmentId: est.id,
      qrToken: 'reg_sync_test_00001',
      qrType: 'REGISTRATION',
      label: 'Lobby',
      now: nowIso,
    });
    const config = loadConfig({ skipDotEnv: true, NODE_ENV: 'test', APP_PUBLIC_URL: 'https://queueless.example' });
    const qrService = createQrService({ config, db: srcDb, qrRepo, serviceRepo });
    const queueService = createQueueService({ db: srcDb, qrService, serviceRepo, tokenRepo });

    // Issue 5 tokens concurrently into source DB
    const issued = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        queueService.registerToken({ qrToken: regQr.qr_token, serviceId: svc.id, customerName: `P${i + 1}` }),
      ),
    );
    assert.equal(new Set(issued.map((x) => x.token.token_code)).size, 5);

    tgtDb = await openDatabase(`file:${tgtPath}`);
    const report1 = await syncDatabaseData({ sourceDb: srcDb, targetDb: tgtDb });
    assert.equal(report1.indexesVerified, true);
    assert.ok(report1.indexCount > 0);
    assert.equal(report1.tables.queue_tokens.sourceCount, 5);
    assert.equal(report1.tables.queue_tokens.targetCount, 5);
    assert.equal(report1.tables.queue_tokens.inserted, 5);

    // Re-running sync is idempotent and never overwrites/duplicates existing rows
    const report2 = await syncDatabaseData({ sourceDb: srcDb, targetDb: tgtDb });
    assert.equal(report2.tables.queue_tokens.inserted, 0);
    assert.equal(report2.tables.queue_tokens.targetCount, 5);
    assert.equal(TABLE_TRANSFER_ORDER.length, 14);
  } finally {
    if (srcDb) closeDatabase(srcDb);
    if (tgtDb) closeDatabase(tgtDb);
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } catch {}
  }
});

// Live Turso cloud verification — explicitly skipped unless credentials are supplied in env
const hasLiveTursoCreds = Boolean(process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN);
test(
  'P11 Live Turso integration smoke test (requires TURSO_DATABASE_URL & TURSO_AUTH_TOKEN)',
  { skip: hasLiveTursoCreds ? false : 'Live Turso credentials not configured; local libSQL suites verified instead.' },
  async () => {
    const db = await openDatabase({
      url: process.env.TURSO_DATABASE_URL,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
    try {
      const applied = await runMigrations(db);
      assert.ok(Array.isArray(applied));
      const probe = await db.get('SELECT 1 AS ok');
      assert.equal(Number(probe.ok), 1);
    } finally {
      closeDatabase(db);
    }
  },
);
