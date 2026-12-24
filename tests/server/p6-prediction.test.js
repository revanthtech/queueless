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
import { hashPassword } from '../../server/src/services/passwordService.js';
import { createAuthService } from '../../server/src/services/authService.js';
import { createQrService } from '../../server/src/services/qrService.js';
import { createQueueService } from '../../server/src/services/queueService.js';
import {
  isDurationSampleOutlier,
  estimateServiceDuration,
  computeDynamicReturnWindow,
  shouldUpdateWindow,
  shouldEmitDelayAlert,
} from '../../server/src/services/predictionService.js';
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
      reject(new Error(`Timed out waiting for event "${eventName}"`));
    }, timeoutMs);
    function onEvent(data) {
      clearTimeout(timer);
      resolve(data);
    }
    socket.once(eventName, onEvent);
  });
}

function emitWithAck(socket, eventName, payload = {}) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Ack timeout for "${eventName}"`)), 2000);
    socket.emit(eventName, payload, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

async function setupPredictionEnv() {
  const db = await openDatabase(':memory:');
  await runMigrations(db);
  const now = new Date('2026-12-24T10:00:00.000Z');
  const nowIso = now.toISOString();

  const estRepo = createEstablishmentRepository(db);
  const userRepo = createUserRepository(db);
  const sessionRepo = createSessionRepository(db);
  const qrRepo = createQrRepository(db);
  const serviceRepo = createServiceRepository(db);
  const tokenRepo = createTokenRepository(db);
  const predictionRepo = createPredictionRepository(db);

  const estA = await estRepo.create({ publicId: 'est_a', name: 'Clinic A', category: 'CLINIC', timezone: 'UTC', now: nowIso });
  const estB = await estRepo.create({ publicId: 'est_b', name: 'Clinic B', category: 'CLINIC', timezone: 'UTC', now: nowIso });

  const deptA = (await db.run('INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [estA.id, 'General', nowIso, nowIso])).lastInsertRowid;
  const svcA = (await db.run('INSERT INTO services (department_id, name, token_prefix, default_service_minutes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [deptA, 'Consult', 'OPD', 10, nowIso, nowIso])).lastInsertRowid;
  const svcZero = (await db.run('INSERT INTO services (department_id, name, token_prefix, default_service_minutes, is_accepting_tokens, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)', [deptA, 'No Counter Service', 'NOC', 10, nowIso, nowIso])).lastInsertRowid;
  await db.run("INSERT INTO service_counters (service_id, label, status, is_active, updated_at) VALUES (?, 'Room 1', 'ACTIVE', 1, ?)", [svcA, nowIso]);
  await db.run('INSERT INTO queue_settings (establishment_id, service_id, min_window_spread_minutes, max_window_spread_minutes, max_travel_buffer_minutes, delay_alert_threshold_minutes, updated_at) VALUES (?, NULL, 10, 30, 30, 10, ?)', [estA.id, nowIso]);

  const regQrA = await qrRepo.create({ establishmentId: estA.id, qrToken: 'reg_pred_a_00001', qrType: 'REGISTRATION', label: 'Main Gate', now: nowIso });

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
  };

  const queueService = createQueueService({
    db,
    qrService,
    serviceRepo,
    tokenRepo,
    predictionRepo,
    realtimeEmitter: emitterProxy,
    nowFn: () => now,
  });

  const app = createApp(config, { checkDb: async () => true, authService, qrService, queueService });
  const server = http.createServer(app);
  const realtime = createSocketServer({
    httpServer: server,
    config,
    authService,
    serviceRepo,
    tokenRepo,
    getCustomerTokenDto: (row) => queueService.buildCustomerTokenDto(row),
  });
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
    svcZero,
    regQrA,
    predictionRepo,
    queueService,
    loginCookie,
    close: async () => {
      server.closeAllConnections?.();
      await realtime.close();
      await new Promise((resolve) => server.close(resolve));
      closeDatabase(db);
    },
  };
}

test('Outlier filtering rejects invalid samples and extreme 3-hour unclosed tickets', () => {
  const normal = [540, 600, 620, 580, 610, 590];
  assert.equal(isDurationSampleOutlier(0, normal, 10), true);
  assert.equal(isDurationSampleOutlier(-120, normal, 10), true);
  assert.equal(isDurationSampleOutlier(10800, normal, 10), true);
  assert.equal(isDurationSampleOutlier(10, normal, 10), true);
  assert.equal(isDurationSampleOutlier(605, normal, 10), false);

  const est = estimateServiceDuration({
    samples: [
      ...normal.map((s) => ({ duration_seconds: s, is_outlier: 0 })),
      { duration_seconds: 14400, is_outlier: 0 },
    ],
    defaultServiceMinutes: 10,
  });
  assert.ok(est.effectiveMinutes >= 9.5 && est.effectiveMinutes <= 10.5);
  assert.equal(est.outlierCount, 1);
});

test('computeDynamicReturnWindow handles normal, long, zero-counter queues and conservative bounds', () => {
  const now = new Date('2026-12-24T10:00:00.000Z');
  const settings = { min_window_spread_minutes: 10, max_window_spread_minutes: 30 };

  const paused = computeDynamicReturnWindow({ now, tokensAhead: 5, activeCounters: 0, settings });
  assert.equal(paused.isPaused, true);
  assert.equal(paused.estimatedReturnWindowStart, null);
  assert.equal(paused.estimatedReturnWindowEnd, null);

  const shortQ = computeDynamicReturnWindow({
    now,
    tokensAhead: 2,
    activeCounters: 1,
    effectiveDurationMinutes: 10,
    durationStdDevMinutes: 2,
    sampleCount: 10,
    travelTimeBufferMinutes: 15,
    settings,
  });
  assert.equal(shortQ.isPaused, false);
  const shortSpan = (new Date(shortQ.estimatedReturnWindowEnd) - new Date(shortQ.estimatedReturnWindowStart)) / 60000;
  assert.ok(shortSpan >= 10 && shortSpan <= 35);
  const promptDiff = (new Date(shortQ.estimatedReturnWindowStart) - new Date(shortQ.recommendedReturnPromptAt)) / 60000;
  assert.equal(promptDiff, 15);

  const longQ = computeDynamicReturnWindow({
    now,
    tokensAhead: 12,
    activeCounters: 2,
    effectiveDurationMinutes: 12,
    durationStdDevMinutes: 4,
    sampleCount: 15,
    settings,
  });
  assert.ok(new Date(longQ.estimatedReturnWindowStart) > new Date(shortQ.estimatedReturnWindowStart));
});

test('Hysteresis ignores < 5 min fluctuations and delay alert avoids duplicates', () => {
  assert.equal(
    shouldUpdateWindow({
      previousStartIso: '2026-12-24T11:00:00.000Z',
      previousEndIso: '2026-12-24T11:15:00.000Z',
      nextStartIso: '2026-12-24T11:02:00.000Z',
      nextEndIso: '2026-12-24T11:17:00.000Z',
      minShiftMinutes: 5,
    }),
    false,
  );
  assert.equal(
    shouldUpdateWindow({
      previousStartIso: '2026-12-24T11:00:00.000Z',
      previousEndIso: '2026-12-24T11:15:00.000Z',
      nextStartIso: '2026-12-24T11:05:00.000Z',
      nextEndIso: '2026-12-24T11:20:00.000Z',
      minShiftMinutes: 5,
    }),
    true,
  );
  assert.equal(
    shouldEmitDelayAlert({
      previousStartIso: '2026-12-24T11:00:00.000Z',
      nextStartIso: '2026-12-24T11:05:00.000Z',
      thresholdMinutes: 10,
      candidateMessage: 'Shifted',
    }),
    false,
  );
  assert.equal(
    shouldEmitDelayAlert({
      previousStartIso: '2026-12-24T11:00:00.000Z',
      nextStartIso: '2026-12-24T11:20:00.000Z',
      thresholdMinutes: 10,
      latestAlertMessage: 'Same msg',
      candidateMessage: 'Same msg',
    }),
    false,
  );
});

test('PATCH preferences updates travel buffer without altering queue order and clamps bounds', async () => {
  const env = await setupPredictionEnv();
  try {
    const t1 = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;
    const t2 = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;

    const orderBefore = (await env.db.get('SELECT queue_order_key FROM queue_tokens WHERE tracking_token = ?', [t2.tracking_token])).queue_order_key;

    const res = await fetch(`${env.baseUrl}/api/v1/public/tokens/${t2.tracking_token}/preferences`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ travel_time_buffer_minutes: 99, priority_level: 'EMERGENCY' }),
    });
    assert.equal(res.status, 200);
    const updated = (await res.json()).data;
    assert.equal(updated.travel_time_buffer_minutes, 30);
    assert.equal(updated.priority_level, 'NORMAL');
    assert.equal(updated.tokens_ahead, 1);
    const orderAfter = (await env.db.get('SELECT queue_order_key FROM queue_tokens WHERE tracking_token = ?', [t2.tracking_token])).queue_order_key;
    assert.equal(orderAfter, orderBefore);
    const promptDiff = (new Date(updated.estimated_return_window_start) - new Date(updated.recommended_return_prompt_at)) / 60000;
    assert.equal(promptDiff, 30);

    const zeroTok = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcZero })).token;
    assert.equal(zeroTok.estimated_return_window_start, null);
    assert.equal(zeroTok.estimated_return_window_end, null);
    assert.ok(t1.token_code);
  } finally {
    await env.close();
  }
});

test('Staff delay broadcasts DELAY_ALERT via Socket.IO, deduplicates repeats, and enforces scoping', async () => {
  const env = await setupPredictionEnv();
  const sockets = [];
  try {
    const t1 = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;
    const staffACookie = await env.loginCookie('staff@a.local');
    const staffBCookie = await env.loginCookie('staff@b.local');

    const custSock = createClient(env.baseUrl, { transports: ['websocket'], forceNew: true });
    sockets.push(custSock);
    await waitForEvent(custSock, 'connect');
    assert.equal((await emitWithAck(custSock, 'join:token', { tracking_token: t1.tracking_token })).ok, true);

    const unauth = await fetch(`${env.baseUrl}/api/v1/staff/services/${env.svcA}/delay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ delay_minutes: 20, delay_reason: 'Test' }),
    });
    assert.equal(unauth.status, 401);

    const crossEst = await fetch(`${env.baseUrl}/api/v1/staff/services/${env.svcA}/delay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffBCookie },
      body: JSON.stringify({ delay_minutes: 20, delay_reason: 'Unauthorized' }),
    });
    assert.equal(crossEst.status, 403);

    const alertPromise = waitForEvent(custSock, 'notification:created');
    const delayRes = await fetch(`${env.baseUrl}/api/v1/staff/services/${env.svcA}/delay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffACookie },
      body: JSON.stringify({ delay_minutes: 25, delay_reason: 'Emergency case ahead' }),
    });
    assert.equal(delayRes.status, 200);
    const delayBody = (await delayRes.json()).data;
    assert.equal(delayBody.alerts_sent, 1);

    const alert = await alertPromise;
    assert.equal(alert.notification_type, 'DELAY_ALERT');
    assert.match(alert.message, /Emergency case ahead/);

    const repeatRes = await fetch(`${env.baseUrl}/api/v1/staff/services/${env.svcA}/delay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffACookie },
      body: JSON.stringify({ delay_minutes: 25, delay_reason: 'Emergency case ahead' }),
    });
    assert.equal(repeatRes.status, 200);
    assert.equal((await repeatRes.json()).data.alerts_sent, 0);
    assert.equal(
      (await env.db.get("SELECT COUNT(*) AS c FROM notifications WHERE notification_type = 'DELAY_ALERT'")).c,
      1,
    );
  } finally {
    sockets.forEach((s) => s.disconnect());
    await env.close();
  }
});

test('Priority elevation requires reason_category, logs audit trail, recalculates downstream windows, and emits priority:alert', async () => {
  const env = await setupPredictionEnv();
  const sockets = [];
  try {
    const t1 = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;
    const t2 = (await env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcA })).token;
    const t2Row = await env.db.get('SELECT public_id, estimated_return_window_start FROM queue_tokens WHERE tracking_token = ?', [t2.tracking_token]);
    const staffACookie = await env.loginCookie('staff@a.local');

    const badRes = await fetch(`${env.baseUrl}/api/v1/staff/tokens/${t2Row.public_id}/priority`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffACookie },
      body: JSON.stringify({ priority_level: 'EMERGENCY' }),
    });
    assert.equal(badRes.status, 400);

    const staffSock = createClient(env.baseUrl, {
      transports: ['websocket'],
      forceNew: true,
      extraHeaders: { Cookie: staffACookie },
    });
    sockets.push(staffSock);
    await waitForEvent(staffSock, 'connect');
    assert.equal((await emitWithAck(staffSock, 'join:staff_service', { service_id: env.svcA })).ok, true);

    const prioAlertP = waitForEvent(staffSock, 'priority:alert');
    const okRes = await fetch(`${env.baseUrl}/api/v1/staff/tokens/${t2Row.public_id}/priority`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffACookie },
      body: JSON.stringify({
        priority_level: 'EMERGENCY',
        reason_category: 'MEDICAL_EMERGENCY',
        reason_note: 'Chest discomfort',
      }),
    });
    assert.equal(okRes.status, 200);
    const prioAlert = await prioAlertP;
    assert.equal(prioAlert.new_priority, 'EMERGENCY');
    assert.equal(prioAlert.reason_category, 'MEDICAL_EMERGENCY');

    const audit = await env.db.all('SELECT * FROM priority_audit_logs');
    assert.equal(audit.length, 1);
    assert.equal(audit[0].previous_priority, 'NORMAL');
    assert.equal(audit[0].new_priority, 'EMERGENCY');

    const refreshedT1 = await env.queueService.getCustomerToken(t1.tracking_token);
    const refreshedT2 = await env.queueService.getCustomerToken(t2.tracking_token);
    assert.equal(refreshedT2.tokens_ahead, 0);
    assert.equal(refreshedT1.tokens_ahead, 1);
  } finally {
    sockets.forEach((s) => s.disconnect());
    await env.close();
  }
});
