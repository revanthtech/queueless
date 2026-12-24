import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { loadConfig } from '../../server/src/config/env.js';
import { openDatabase, closeDatabase } from '../../server/src/db/client.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { createEstablishmentRepository } from '../../server/src/repositories/establishmentRepository.js';
import { createUserRepository } from '../../server/src/repositories/userRepository.js';
import { createSessionRepository } from '../../server/src/repositories/sessionRepository.js';
import { createQrRepository } from '../../server/src/repositories/qrRepository.js';
import { createServiceRepository } from '../../server/src/repositories/serviceRepository.js';
import { createTokenRepository } from '../../server/src/repositories/tokenRepository.js';
import { createPredictionRepository } from '../../server/src/repositories/predictionRepository.js';
import { createStaffRepository } from '../../server/src/repositories/staffRepository.js';
import { hashPassword } from '../../server/src/services/passwordService.js';
import { createAuthService } from '../../server/src/services/authService.js';
import { createQrService } from '../../server/src/services/qrService.js';
import { createQueueService } from '../../server/src/services/queueService.js';
import { createStaffQueueService } from '../../server/src/services/staffQueueService.js';
import { createSocketServer } from '../../server/src/realtime/socketServer.js';
import { createApp } from '../../server/src/app.js';

const require = createRequire(import.meta.url);
const { io: createClient } = require('../../client/node_modules/socket.io-client/build/cjs/index.js');

function cookieHeader(res, name = 'ql_session') {
  const m = (res.headers.get('set-cookie') || '').match(new RegExp(`${name}=([^;]+)`));
  return m ? `${name}=${m[1]}` : '';
}

function waitForEvent(socket, eventName, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, onEvent);
      reject(new Error(`Timed out waiting for "${eventName}"`));
    }, timeoutMs);
    function onEvent(data) {
      clearTimeout(timer);
      resolve(data);
    }
    socket.once(eventName, onEvent);
  });
}

async function setupStaffTestEnv() {
  const db = await openDatabase(':memory:');
  await runMigrations(db);
  let now = new Date('2026-12-24T10:00:00.000Z');
  const nowIso = now.toISOString();

  const estRepo = createEstablishmentRepository(db);
  const userRepo = createUserRepository(db);
  const sessionRepo = createSessionRepository(db);
  const qrRepo = createQrRepository(db);
  const serviceRepo = createServiceRepository(db);
  const tokenRepo = createTokenRepository(db);
  const predictionRepo = createPredictionRepository(db);
  const staffRepo = createStaffRepository(db);

  const estA = await estRepo.create({ publicId: 'est_a', name: 'Clinic A', category: 'CLINIC', timezone: 'UTC', now: nowIso });
  const estB = await estRepo.create({ publicId: 'est_b', name: 'Clinic B', category: 'CLINIC', timezone: 'UTC', now: nowIso });

  const deptA = (await db.run('INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [estA.id, 'OPD', nowIso, nowIso])).lastInsertRowid;
  const svcA = (await db.run('INSERT INTO services (department_id, name, token_prefix, default_service_minutes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [deptA, 'Consult', 'OPD', 10, nowIso, nowIso])).lastInsertRowid;
  const cnt1 = (await db.run("INSERT INTO service_counters (service_id, label, status, is_active, updated_at) VALUES (?, 'Room 1', 'ACTIVE', 1, ?)", [svcA, nowIso])).lastInsertRowid;
  const cnt2 = (await db.run("INSERT INTO service_counters (service_id, label, status, is_active, updated_at) VALUES (?, 'Room 2', 'ACTIVE', 1, ?)", [svcA, nowIso])).lastInsertRowid;
  await db.run('INSERT INTO queue_settings (establishment_id, service_id, missed_turn_policy, requeue_offset_positions, max_missed_turns, updated_at) VALUES (?, NULL, ?, 1, 2, ?)', [estA.id, 'REQUEUE_OFFSET', nowIso]);

  const regQrA = await qrRepo.create({ establishmentId: estA.id, qrToken: 'reg_staff_a_0001', qrType: 'REGISTRATION', label: 'Main Gate', now: nowIso });

  const pwHash = await hashPassword('StrongPass!2026');
  await userRepo.create({ publicId: 'usr_stf_a', establishmentId: estA.id, fullName: 'Staff A', email: 'staff@a.local', passwordHash: pwHash, role: 'STAFF', now: nowIso });
  await userRepo.create({ publicId: 'usr_stf_b', establishmentId: estB.id, fullName: 'Staff B', email: 'staff@b.local', passwordHash: pwHash, role: 'STAFF', now: nowIso });

  const config = loadConfig({
    NODE_ENV: 'test',
    CLIENT_ORIGIN: 'http://localhost:5173',
    APP_PUBLIC_URL: 'https://queueless.example',
    LOG_LEVEL: 'silent',
    skipDotEnv: true,
  });

  const authService = createAuthService({ config, userRepo, sessionRepo, nowFn: () => now });
  const qrService = createQrService({ config, db, qrRepo, serviceRepo, nowFn: () => now });

  let activeEmitter = null;
  const emitterProxy = {
    emitTokenMutation: (p) => activeEmitter?.emitTokenMutation(p),
    emitPriorityAlert: (p) => activeEmitter?.emitPriorityAlert(p),
    emitCounterUpdated: (p) => activeEmitter?.emitCounterUpdated(p),
  };

  const queueService = createQueueService({ db, qrService, serviceRepo, tokenRepo, predictionRepo, realtimeEmitter: emitterProxy, nowFn: () => now });
  const staffQueueService = createStaffQueueService({ db, staffRepo, serviceRepo, tokenRepo, predictionRepo, queueService, realtimeEmitter: emitterProxy, nowFn: () => now });
  const app = createApp(config, { checkDb: async () => true, authService, qrService, queueService, staffQueueService });
  const server = http.createServer(app);
  const realtime = createSocketServer({ httpServer: server, config, authService, serviceRepo, tokenRepo, getCustomerTokenDto: (r) => queueService.buildCustomerTokenDto(r) });
  activeEmitter = realtime.emitter;

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function loginCookie(email) {
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email, password: 'StrongPass!2026' }),
    });
    assert.equal(res.status, 200);
    return cookieHeader(res);
  }

  return {
    db,
    baseUrl,
    svcA,
    cnt1,
    cnt2,
    regQrA,
    queueService,
    staffQueueService,
    loginCookie,
    advanceMs: (ms) => {
      now = new Date(now.getTime() + ms);
    },
    close: async () => {
      server.closeAllConnections?.();
      await realtime.close();
      await new Promise((resolve) => server.close(resolve));
      closeDatabase(db);
    },
  };
}

test('P7-03: Manual staff arrival override requires reason, audits immutably, rejects duplicates & cross-establishment', async () => {
  const env = await setupStaffTestEnv();
  try {
    const tok = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;
    const row = await env.db.get('SELECT public_id, id FROM queue_tokens WHERE tracking_token = ?', [tok.tracking_token]);
    const staffACookie = await env.loginCookie('staff@a.local');
    const staffBCookie = await env.loginCookie('staff@b.local');

    const unauth = await fetch(`${env.baseUrl}/api/v1/staff/tokens/${row.public_id}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ reason: 'Dead battery' }),
    });
    assert.equal(unauth.status, 401);

    const cross = await fetch(`${env.baseUrl}/api/v1/staff/tokens/${row.public_id}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffBCookie },
      body: JSON.stringify({ reason: 'Dead battery' }),
    });
    assert.equal(cross.status, 404);

    const noReason = await fetch(`${env.baseUrl}/api/v1/staff/tokens/${row.public_id}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffACookie },
      body: JSON.stringify({ reason: '' }),
    });
    assert.equal(noReason.status, 400);

    const ok = await fetch(`${env.baseUrl}/api/v1/staff/tokens/${row.public_id}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffACookie },
      body: JSON.stringify({ reason: 'Customer phone battery dead' }),
    });
    assert.equal(ok.status, 200);
    const body = (await ok.json()).data;
    assert.equal(body.status, 'ARRIVED_VERIFIED');
    assert.equal(body.manual_override, true);

    const history = await env.db.get('SELECT * FROM token_status_history WHERE token_id = ? ORDER BY id DESC LIMIT 1', [row.id]);
    assert.equal(history.to_status, 'ARRIVED_VERIFIED');
    assert.equal(history.actor_type, 'STAFF');
    assert.ok(history.actor_user_id);
    assert.equal(history.reason, 'Customer phone battery dead');
    assert.match(history.metadata_json, /manual_override/);

    const dup = await fetch(`${env.baseUrl}/api/v1/staff/tokens/${row.public_id}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffACookie },
      body: JSON.stringify({ reason: 'Repeat click' }),
    });
    assert.equal(dup.status, 409);
  } finally {
    await env.close();
  }
});

test('Staff full lifecycle: Call Next requires verified arrival, starts/completes service & records duration sample', async () => {
  const env = await setupStaffTestEnv();
  const sockets = [];
  try {
    const t1 = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;
    const t2 = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;
    const row1 = await env.db.get('SELECT public_id FROM queue_tokens WHERE tracking_token = ?', [t1.tracking_token]);
    const row2 = await env.db.get('SELECT public_id, id FROM queue_tokens WHERE tracking_token = ?', [t2.tracking_token]);

    const staffCookie = await env.loginCookie('staff@a.local');
    const post = (path, body = {}) =>
      fetch(`${env.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffCookie },
        body: JSON.stringify(body),
      });

    // Neither token is verified yet -> both Call Next and direct Call MUST fail with 409 ARRIVAL_VERIFICATION_REQUIRED
    const blockedNext = await post(`/api/v1/staff/services/${env.svcA}/call-next`, { counter_id: env.cnt1 });
    assert.equal(blockedNext.status, 409);
    assert.equal((await blockedNext.json()).error.code, 'ARRIVAL_VERIFICATION_REQUIRED');

    const blockedDirect = await post(`/api/v1/staff/tokens/${row1.public_id}/call`, { counter_id: env.cnt1 });
    assert.equal(blockedDirect.status, 409);
    assert.equal((await blockedDirect.json()).error.code, 'ARRIVAL_VERIFICATION_REQUIRED');

    // Verify t2 manually so Call Next picks verified t2 (leaving unverified t1 ineligible)
    assert.equal((await post(`/api/v1/staff/tokens/${row2.public_id}/verify-arrival`, { reason: 'At desk' })).status, 200);

    const custSock = createClient(env.baseUrl, { transports: ['websocket'], forceNew: true });
    sockets.push(custSock);
    await waitForEvent(custSock, 'connect');
    await new Promise((r) => custSock.emit('join:token', { tracking_token: t2.tracking_token }, r));

    const calledP = waitForEvent(custSock, 'token:updated');
    const callRes = await post(`/api/v1/staff/services/${env.svcA}/call-next`, { counter_id: env.cnt1 });
    assert.equal(callRes.status, 200);
    assert.equal((await callRes.json()).data.token_code, t2.token_code);
    assert.equal((await calledP).status, 'CALLED');

    // Second Call Next MUST be blocked because t1 has NOT verified arrival yet
    const callResBlocked = await post(`/api/v1/staff/services/${env.svcA}/call-next`, { counter_id: env.cnt2 });
    assert.equal(callResBlocked.status, 409);
    assert.equal((await callResBlocked.json()).error.code, 'ARRIVAL_VERIFICATION_REQUIRED');

    // Once t1 is manually verified with a mandatory reason, Call Next succeeds
    assert.equal((await post(`/api/v1/staff/tokens/${row1.public_id}/verify-arrival`, { reason: 'Confirmed at desk' })).status, 200);
    const callRes2 = await post(`/api/v1/staff/services/${env.svcA}/call-next`, { counter_id: env.cnt2 });
    assert.equal(callRes2.status, 200);
    assert.equal((await callRes2.json()).data.token_code, t1.token_code);

    assert.equal((await post(`/api/v1/staff/tokens/${row2.public_id}/complete`)).status, 409);

    assert.equal((await post(`/api/v1/staff/tokens/${row2.public_id}/start-service`)).status, 200);
    env.advanceMs(9 * 60 * 1000);
    assert.equal((await post(`/api/v1/staff/tokens/${row2.public_id}/complete`)).status, 200);

    const sample = await env.db.get('SELECT * FROM service_duration_samples WHERE token_id = ?', [row2.id]);
    assert.equal(sample.duration_seconds, 540);
    assert.equal(sample.is_outlier, 0);

    assert.equal((await post(`/api/v1/staff/tokens/${row2.public_id}/verify-arrival`, { reason: 'Too late' })).status, 409);
    assert.ok(row1.public_id);
  } finally {
    sockets.forEach((s) => s.disconnect());
    await env.close();
  }
});

test('Arrival verification enforcement: empty queue returns 404, unverified EMERGENCY never bypasses verification, verified priority order preserved', async () => {
  const env = await setupStaffTestEnv();
  try {
    const staffCookie = await env.loginCookie('staff@a.local');
    const post = (path, body = {}) =>
      fetch(`${env.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffCookie },
        body: JSON.stringify(body),
      });

    // Empty queue returns 404 QUEUE_EMPTY
    const emptyRes = await post(`/api/v1/staff/services/${env.svcA}/call-next`, { counter_id: env.cnt1 });
    assert.equal(emptyRes.status, 404);
    assert.equal((await emptyRes.json()).error.code, 'QUEUE_EMPTY');

    // Add QR 2 for customer verification check
    const nowIso = new Date().toISOString();
    const arrQr = await env.db.run(
      `INSERT INTO qr_codes (establishment_id, qr_token, qr_type, label, is_active, created_at)
       VALUES ((SELECT establishment_id FROM services s JOIN departments d ON d.id = s.department_id WHERE s.id = ?), 'arr_enforce_desk_001', 'ARRIVAL_VERIFICATION', 'Desk', 1, ?)`,
      [env.svcA, nowIso],
    );
    assert.ok(arrQr.lastInsertRowid);

    const normal = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;
    const emergency = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;
    const prio = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;
    const normalRow = await env.db.get('SELECT public_id FROM queue_tokens WHERE tracking_token = ?', [normal.tracking_token]);
    const emergencyRow = await env.db.get('SELECT public_id FROM queue_tokens WHERE tracking_token = ?', [emergency.tracking_token]);
    const prioRow = await env.db.get('SELECT public_id FROM queue_tokens WHERE tracking_token = ?', [prio.tracking_token]);

    // Elevate emergency & priority while unverified
    const elevate = (pubId, level) =>
      fetch(`${env.baseUrl}/api/v1/staff/tokens/${pubId}/priority`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffCookie },
        body: JSON.stringify({ priority_level: level, reason_category: 'MEDICAL_EMERGENCY' }),
      });
    assert.equal((await elevate(emergencyRow.public_id, 'EMERGENCY')).status, 200);
    assert.equal((await elevate(prioRow.public_id, 'PRIORITY')).status, 200);

    // Direct API bypass against unverified EMERGENCY token is strictly blocked
    const bypassEmergency = await post(`/api/v1/staff/tokens/${emergencyRow.public_id}/call`, { counter_id: env.cnt1 });
    assert.equal(bypassEmergency.status, 409);
    assert.equal((await bypassEmergency.json()).error.code, 'ARRIVAL_VERIFICATION_REQUIRED');

    // Verify normal via QR 2 and priority via manual staff override; emergency still unverified
    await env.queueService.verifyArrival({ rawTrackingToken: normal.tracking_token, qrToken: 'arr_enforce_desk_001' });
    assert.equal((await post(`/api/v1/staff/tokens/${prioRow.public_id}/verify-arrival`, { reason: 'Present in lobby' })).status, 200);

    // Call Next picks verified PRIORITY ahead of verified NORMAL, skipping unverified EMERGENCY
    const first = await post(`/api/v1/staff/services/${env.svcA}/call-next`, { counter_id: env.cnt1 });
    assert.equal(first.status, 200);
    assert.equal((await first.json()).data.token_code, prio.token_code);

    // Once EMERGENCY is verified manually with a reason, it immediately precedes verified NORMAL
    assert.equal((await post(`/api/v1/staff/tokens/${emergencyRow.public_id}/verify-arrival`, { reason: 'Brought via ambulance' })).status, 200);
    const second = await post(`/api/v1/staff/services/${env.svcA}/call-next`, { counter_id: env.cnt2 });
    assert.equal(second.status, 200);
    assert.equal((await second.json()).data.token_code, emergency.token_code);

    // Individual Call works on remaining verified NORMAL token
    const third = await post(`/api/v1/staff/tokens/${normalRow.public_id}/call`, { counter_id: env.cnt1 });
    assert.equal(third.status, 200);
    assert.equal((await third.json()).data.token_code, normal.token_code);
  } finally {
    await env.close();
  }
});

test('Absence, requeue offset, max missed turns, walk-in assist, and counter pause recalculation work cleanly', async () => {
  const env = await setupStaffTestEnv();
  try {
    const staffCookie = await env.loginCookie('staff@a.local');
    const post = (path, body = {}) =>
      fetch(`${env.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffCookie },
        body: JSON.stringify(body),
      });

    const walkIn = await post(`/api/v1/staff/services/${env.svcA}/tokens/walk-in`, { customer_name: 'Senior Guest' });
    assert.equal(walkIn.status, 201);
    const wData = (await walkIn.json()).data;
    assert.equal(wData.token_code, 'OPD-001');

    assert.equal((await post(`/api/v1/staff/tokens/${wData.public_id}/mark-absent`)).status, 200);
    assert.equal((await post(`/api/v1/staff/tokens/${wData.public_id}/requeue`)).status, 200);

    assert.equal((await post(`/api/v1/staff/tokens/${wData.public_id}/mark-absent`)).status, 200);
    const rq2 = await post(`/api/v1/staff/tokens/${wData.public_id}/requeue`);
    assert.equal(rq2.status, 200);
    assert.equal((await rq2.json()).data.status, 'MISSED');

    const tok = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;
    assert.ok(tok.estimated_return_window_start);

    for (const cid of [env.cnt1, env.cnt2]) {
      const pRes = await fetch(`${env.baseUrl}/api/v1/staff/counters/${cid}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffCookie },
        body: JSON.stringify({ status: 'PAUSED' }),
      });
      assert.equal(pRes.status, 200);
    }
    const afterPause = await env.queueService.getCustomerToken(tok.tracking_token);
    assert.equal(afterPause.estimated_return_window_start, null);
    assert.equal(afterPause.active_counters, 0);
  } finally {
    await env.close();
  }
});
