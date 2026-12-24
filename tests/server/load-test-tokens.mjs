import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { loadConfig } from '../../server/src/config/env.js';
import { openDatabase, closeDatabase } from '../../server/src/db/client.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { createEstablishmentRepository } from '../../server/src/repositories/establishmentRepository.js';
import { createQrRepository } from '../../server/src/repositories/qrRepository.js';
import { createServiceRepository } from '../../server/src/repositories/serviceRepository.js';
import { createTokenRepository } from '../../server/src/repositories/tokenRepository.js';
import { createQrService } from '../../server/src/services/qrService.js';
import { createQueueService } from '../../server/src/services/queueService.js';

const CONCURRENCY = Number.parseInt(process.env.LOAD_TEST_COUNT || '50', 10);
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'queueless-load-'));
const dbUrl = `file:${path.join(tmpDir, 'load-local.db')}`;

let db = null;
try {
  db = await openDatabase(dbUrl);
  await runMigrations(db);
  const nowIso = new Date().toISOString();
  const est = await createEstablishmentRepository(db).create({
    publicId: 'est_load',
    name: 'Load Test Clinic',
    category: 'CLINIC',
    timezone: 'UTC',
    now: nowIso,
  });
  const dept = await db.run(
    'INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
    [est.id, 'OPD', nowIso, nowIso],
  );
  const svc = await db.run(
    'INSERT INTO services (department_id, name, token_prefix, default_service_minutes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    [dept.lastInsertRowid, 'General', 'LD', 8, nowIso, nowIso],
  );
  await db.run(
    "INSERT INTO service_counters (service_id, label, status, is_active, updated_at) VALUES (?, 'Counter 1', 'ACTIVE', 1, ?)",
    [svc.lastInsertRowid, nowIso],
  );

  const qrRepo = createQrRepository(db);
  const serviceRepo = createServiceRepository(db);
  const tokenRepo = createTokenRepository(db);
  const regQr = await qrRepo.create({
    establishmentId: est.id,
    qrToken: 'reg_load_test_00001',
    qrType: 'REGISTRATION',
    label: 'Load Stand',
    now: nowIso,
  });

  const config = loadConfig({ skipDotEnv: true, NODE_ENV: 'test', APP_PUBLIC_URL: 'https://queueless.example' });
  const qrService = createQrService({ config, db, qrRepo, serviceRepo });
  const queueService = createQueueService({ db, qrService, serviceRepo, tokenRepo });

  const start = Date.now();
  const results = await Promise.all(
    Array.from({ length: CONCURRENCY }, (_, i) =>
      queueService.registerToken({
        qrToken: regQr.qr_token,
        serviceId: svc.lastInsertRowid,
        customerName: `Guest ${i + 1}`,
        idempotencyKey: `load_idem_${String(i + 1).padStart(4, '0')}`,
      }),
    ),
  );
  const elapsedMs = Date.now() - start;

  const codes = new Set(results.map((r) => r.token.token_code));
  const trackingTokens = new Set(results.map((r) => r.token.tracking_token));
  const seqCount = (await db.get('SELECT last_number FROM daily_token_sequences WHERE service_id = ?', [svc.lastInsertRowid])).last_number;
  const rowCount = (await db.get('SELECT COUNT(*) AS count FROM queue_tokens WHERE service_id = ?', [svc.lastInsertRowid])).count;

  assert.equal(codes.size, CONCURRENCY, 'Every concurrent registration must receive a unique token_code');
  assert.equal(trackingTokens.size, CONCURRENCY, 'Every registration must receive a unique tracking_token');
  assert.equal(seqCount, CONCURRENCY, 'Sequence counter must equal total issued tokens');
  assert.equal(rowCount, CONCURRENCY, 'Database row count must equal total issued tokens');

  console.log(
    JSON.stringify(
      {
        status: 'PASS',
        db: 'file:load-local.db (@libsql/client)',
        concurrentRequests: CONCURRENCY,
        uniqueTokenCodes: codes.size,
        uniqueTrackingTokens: trackingTokens.size,
        sequenceLastNumber: seqCount,
        dbRowCount: rowCount,
        elapsedMs,
        firstToken: `LD-001`,
        lastToken: `LD-${String(CONCURRENCY).padStart(3, '0')}`,
      },
      null,
      2,
    ),
  );
} finally {
  if (db) closeDatabase(db);
  try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } catch {}
}
