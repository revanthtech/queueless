import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { loadConfig } from '../../server/src/config/env.js';
import { openDatabase, closeDatabase } from '../../server/src/db/client.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { createEstablishmentRepository } from '../../server/src/repositories/establishmentRepository.js';
import { createQrRepository } from '../../server/src/repositories/qrRepository.js';
import { createServiceRepository } from '../../server/src/repositories/serviceRepository.js';
import { createTokenRepository } from '../../server/src/repositories/tokenRepository.js';
import { createQrService } from '../../server/src/services/qrService.js';
import { createQueueService } from '../../server/src/services/queueService.js';
import { createApp } from '../../server/src/app.js';

async function setupTokenTestEnv() {
  const db = openDatabase(':memory:');
  runMigrations(db);
  let now = new Date('2026-12-24T10:00:00.000Z');
  const nowIso = now.toISOString();

  const estRepo = createEstablishmentRepository(db);
  const qrRepo = createQrRepository(db);
  const serviceRepo = createServiceRepository(db);
  const tokenRepo = createTokenRepository(db);

  const estA = estRepo.create({ publicId: 'est_a', name: 'Alderwood Clinic', category: 'CLINIC', timezone: 'Asia/Kolkata', now: nowIso });
  const estB = estRepo.create({ publicId: 'est_b', name: 'Northgate Lab', category: 'DIAGNOSTIC', timezone: 'Asia/Kolkata', now: nowIso });

  const deptA = Number(
    db.prepare('INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(estA.id, 'General Medicine', nowIso, nowIso).lastInsertRowid,
  );
  const svcA = Number(
    db.prepare('INSERT INTO services (department_id, name, token_prefix, default_service_minutes, is_accepting_tokens, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)')
      .run(deptA, 'Consultation', 'OPD', 10, nowIso, nowIso).lastInsertRowid,
  );
  const svcPaused = Number(
    db.prepare('INSERT INTO services (department_id, name, token_prefix, default_service_minutes, is_accepting_tokens, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)')
      .run(deptA, 'Paused Desk', 'PAU', 10, nowIso, nowIso).lastInsertRowid,
  );
  db.prepare("INSERT INTO service_counters (service_id, label, status, is_active, updated_at) VALUES (?, 'Room 1', 'ACTIVE', 1, ?)").run(svcA, nowIso);
  db.prepare('INSERT INTO queue_settings (establishment_id, service_id, max_travel_buffer_minutes, updated_at) VALUES (?, NULL, 30, ?)').run(estA.id, nowIso);

  const deptB = Number(
    db.prepare('INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(estB.id, 'Lab', nowIso, nowIso).lastInsertRowid,
  );
  const svcB = Number(
    db.prepare('INSERT INTO services (department_id, name, token_prefix, default_service_minutes, is_accepting_tokens, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)')
      .run(deptB, 'Blood Test', 'LAB', 8, nowIso, nowIso).lastInsertRowid,
  );

  const regQrA = qrRepo.create({ establishmentId: estA.id, qrToken: 'reg_alderwood_entry_0001', qrType: 'REGISTRATION', label: 'Main Entrance', now: nowIso });
  const arrQrA = qrRepo.create({ establishmentId: estA.id, qrToken: 'arr_alderwood_desk_0001', qrType: 'ARRIVAL_VERIFICATION', label: 'Check-In Desk', now: nowIso });
  const arrQrB = qrRepo.create({ establishmentId: estB.id, qrToken: 'arr_northgate_desk_0001', qrType: 'ARRIVAL_VERIFICATION', label: 'Lab Desk', now: nowIso });
  const expArrA = qrRepo.create({
    establishmentId: estA.id,
    qrToken: 'arr_alderwood_expired_01',
    qrType: 'ARRIVAL_VERIFICATION',
    label: 'Old Stand',
    expiresAt: '2026-12-24T09:00:00.000Z',
    now: nowIso,
  });

  const config = loadConfig({
    NODE_ENV: 'test',
    CLIENT_ORIGIN: 'http://localhost:5173',
    APP_PUBLIC_URL: 'https://queueless.example',
    LOG_LEVEL: 'silent',
    skipDotEnv: true,
  });

  const qrService = createQrService({ config, db, qrRepo, serviceRepo, nowFn: () => now });
  const queueService = createQueueService({ db, qrService, serviceRepo, tokenRepo, nowFn: () => now });
  const app = createApp(config, { checkDb: () => true, qrService, queueService });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  return {
    db,
    baseUrl,
    svcA,
    svcPaused,
    svcB,
    regQrA,
    arrQrA,
    arrQrB,
    expArrA,
    queueService,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      closeDatabase(db);
    },
  };
}

test('Token issuance enforces NORMAL priority, estimated windows, buffer clamp, and idempotency', async () => {
  const env = await setupTokenTestEnv();
  try {
    const res1 = await fetch(`${env.baseUrl}/api/v1/public/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({
        qr_token: env.regQrA.qr_token,
        service_id: env.svcA,
        customer_name: 'A. Rao',
        travel_time_buffer_minutes: 999,
        priority_level: 'EMERGENCY', // must be ignored by server
        idempotency_key: 'idem_req_00001',
      }),
    });
    assert.equal(res1.status, 201);
    const body1 = await res1.json();
    assert.equal(body1.data.token_code, 'OPD-001');
    assert.equal(body1.data.status, 'WAITING');
    assert.equal(body1.data.priority_level, 'NORMAL');
    assert.equal(body1.data.travel_time_buffer_minutes, 30); // clamped to max_travel_buffer_minutes
    assert.ok(body1.data.estimated_return_window_start);
    assert.ok(body1.data.estimated_return_window_end);
    assert.match(body1.data.tracking_token, /^trk_/);
    assert.equal(body1.meta.duplicate, false);

    // Duplicate retry with same idempotency_key returns existing token without creating a second
    const res2 = await fetch(`${env.baseUrl}/api/v1/public/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({
        qr_token: env.regQrA.qr_token,
        service_id: env.svcA,
        idempotency_key: 'idem_req_00001',
      }),
    });
    assert.equal(res2.status, 200);
    const body2 = await res2.json();
    assert.equal(body2.data.token_code, 'OPD-001');
    assert.equal(body2.data.tracking_token, body1.data.tracking_token);
    assert.equal(body2.meta.duplicate, true);
    assert.equal(env.db.prepare('SELECT COUNT(*) AS c FROM queue_tokens').get().c, 1);

    // Numeric tracking IDs rejected
    const badTrack = await fetch(`${env.baseUrl}/api/v1/public/tokens/1`);
    assert.equal(badTrack.status, 400);
  } finally {
    await env.close();
  }
});

test('Atomic daily sequences handle 15 sequential/concurrent registrations with zero duplicates', async () => {
  const env = await setupTokenTestEnv();
  try {
    const calls = Array.from({ length: 15 }, (_, idx) =>
      env.queueService.registerToken({
        qrToken: env.regQrA.qr_token,
        serviceId: env.svcA,
        idempotencyKey: `batch_idem_${String(idx).padStart(4, '0')}`,
      }),
    );
    const codes = new Set(calls.map((c) => c.token.token_code));
    assert.equal(codes.size, 15);
    assert.ok(codes.has('OPD-001'));
    assert.ok(codes.has('OPD-015'));
  } finally {
    await env.close();
  }
});

test('Registration rejects arrival QR, cross-establishment service, and paused service', async () => {
  const env = await setupTokenTestEnv();
  try {
    const wrongQr = await fetch(`${env.baseUrl}/api/v1/public/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ qr_token: env.arrQrA.qr_token, service_id: env.svcA }),
    });
    assert.equal(wrongQr.status, 400);
    assert.equal((await wrongQr.json()).error.code, 'INVALID_QR_TYPE');

    const crossEst = await fetch(`${env.baseUrl}/api/v1/public/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ qr_token: env.regQrA.qr_token, service_id: env.svcB }),
    });
    assert.equal(crossEst.status, 403);
    assert.equal((await crossEst.json()).error.code, 'SERVICE_ESTABLISHMENT_MISMATCH');

    const paused = await fetch(`${env.baseUrl}/api/v1/public/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ qr_token: env.regQrA.qr_token, service_id: env.svcPaused }),
    });
    assert.equal(paused.status, 409);
    assert.equal((await paused.json()).error.code, 'SERVICE_PAUSED');
  } finally {
    await env.close();
  }
});

test('Arrival verification enforces ARRIVAL_VERIFICATION type, same establishment, expiry, idempotency, and verifiable status', async () => {
  const env = await setupTokenTestEnv();
  try {
    const reg = env.queueService.registerToken({
      qrToken: env.regQrA.qr_token,
      serviceId: env.svcA,
    });
    const trackingToken = reg.token.tracking_token;

    // Wrong QR type (using registration QR for arrival verification)
    const wrongType = await fetch(`${env.baseUrl}/api/v1/public/tokens/${trackingToken}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ qr_token: env.regQrA.qr_token }),
    });
    assert.equal(wrongType.status, 400);
    assert.equal((await wrongType.json()).error.code, 'INVALID_QR_TYPE');

    // Cross-establishment arrival QR
    const wrongEst = await fetch(`${env.baseUrl}/api/v1/public/tokens/${trackingToken}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ qr_token: env.arrQrB.qr_token }),
    });
    assert.equal(wrongEst.status, 403);
    assert.equal((await wrongEst.json()).error.code, 'QR_ESTABLISHMENT_MISMATCH');

    // Expired arrival QR
    const expired = await fetch(`${env.baseUrl}/api/v1/public/tokens/${trackingToken}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ qr_token: env.expArrA.qr_token }),
    });
    assert.equal(expired.status, 410);
    assert.equal((await expired.json()).error.code, 'QR_EXPIRED');

    // Valid arrival verification succeeds (also accepting full scanned URL)
    const ok = await fetch(`${env.baseUrl}/api/v1/public/tokens/${trackingToken}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ qr_token: `https://queueless.example/verify-arrival/${env.arrQrA.qr_token}` }),
    });
    assert.equal(ok.status, 200);
    const okBody = await ok.json();
    assert.equal(okBody.data.status, 'ARRIVED_VERIFIED');
    assert.equal(okBody.data.already_verified, false);
    assert.ok(okBody.data.arrival_verified_at);

    // Re-scan is idempotent and does not duplicate history rows
    const historyCountBefore = env.db.prepare('SELECT COUNT(*) AS c FROM token_status_history').get().c;
    const rescan = await fetch(`${env.baseUrl}/api/v1/public/tokens/${trackingToken}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ qr_token: env.arrQrA.qr_token }),
    });
    assert.equal(rescan.status, 200);
    assert.equal((await rescan.json()).data.already_verified, true);
    assert.equal(env.db.prepare('SELECT COUNT(*) AS c FROM token_status_history').get().c, historyCountBefore);

    // Terminal token cannot verify arrival
    const completed = env.queueService.registerToken({
      qrToken: env.regQrA.qr_token,
      serviceId: env.svcA,
    });
    env.db.prepare("UPDATE queue_tokens SET status = 'COMPLETED' WHERE tracking_token = ?").run(completed.token.tracking_token);
    const terminalRes = await fetch(`${env.baseUrl}/api/v1/public/tokens/${completed.token.tracking_token}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ qr_token: env.arrQrA.qr_token }),
    });
    assert.equal(terminalRes.status, 409);
    assert.equal((await terminalRes.json()).error.code, 'INVALID_STATUS_TRANSITION');
  } finally {
    await env.close();
  }
});
