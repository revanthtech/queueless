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
import {
  computeDepartureGuidance,
  formatDelayShiftMessage,
} from '../../server/src/services/predictionService.js';
import { createSocketServer } from '../../server/src/realtime/socketServer.js';
import { createApp } from '../../server/src/app.js';
import {
  getDepartureGuidance,
  computeQueueProgress,
  getCallAlertContent,
} from '../../client/src/utils/departureGuidance.js';

const require = createRequire(import.meta.url);
const { io: createClient } = require('../../client/node_modules/socket.io-client/build/cjs/index.js');

function cookieHeader(res, name = 'ql_session') {
  const m = (res.headers.get('set-cookie') || '').match(new RegExp(`${name}=([^;]+)`));
  return m ? `${name}=${m[1]}` : '';
}

function waitForEvent(socket, eventName, timeoutMs = 2500) {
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

function waitForTokenStatus(socket, expectedStatus, timeoutMs = 2500) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('token:updated', onEvent);
      reject(new Error(`Timed out waiting for token:updated status "${expectedStatus}"`));
    }, timeoutMs);
    function onEvent(data) {
      if (data?.status === expectedStatus) {
        clearTimeout(timer);
        socket.off('token:updated', onEvent);
        resolve(data);
      }
    }
    socket.on('token:updated', onEvent);
  });
}

async function setupCustomerUxEnv({ timezone = 'Asia/Kolkata', initialNow = '2026-12-24T10:00:00.000Z' } = {}) {
  const db = await openDatabase(':memory:');
  await runMigrations(db);
  let now = new Date(initialNow);
  const nowIso = now.toISOString();

  const estRepo = createEstablishmentRepository(db);
  const userRepo = createUserRepository(db);
  const sessionRepo = createSessionRepository(db);
  const qrRepo = createQrRepository(db);
  const serviceRepo = createServiceRepository(db);
  const tokenRepo = createTokenRepository(db);
  const predictionRepo = createPredictionRepository(db);
  const staffRepo = createStaffRepository(db);

  const est = await estRepo.create({
    publicId: 'est_ux_a',
    name: 'Sunrise Clinic',
    category: 'CLINIC',
    timezone,
    now: nowIso,
  });

  const deptId = (
    await db.run('INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [
      est.id,
      'General',
      nowIso,
      nowIso,
    ])
  ).lastInsertRowid;
  const svcId = (
    await db.run(
      'INSERT INTO services (department_id, name, token_prefix, default_service_minutes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [deptId, 'Consultation', 'GEN', 10, nowIso, nowIso],
    )
  ).lastInsertRowid;
  const cnt1 = (
    await db.run(
      "INSERT INTO service_counters (service_id, label, status, is_active, updated_at) VALUES (?, 'Counter 1', 'ACTIVE', 1, ?)",
      [svcId, nowIso],
    )
  ).lastInsertRowid;
  await db.run(
    'INSERT INTO queue_settings (establishment_id, service_id, missed_turn_policy, requeue_offset_positions, max_missed_turns, max_travel_buffer_minutes, updated_at) VALUES (?, NULL, ?, 1, 2, 45, ?)',
    [est.id, 'REQUEUE_OFFSET', nowIso],
  );

  const regQr = await qrRepo.create({
    establishmentId: est.id,
    qrToken: 'reg_ux_clinic_0001',
    qrType: 'REGISTRATION',
    label: 'Reception QR',
    now: nowIso,
  });

  const pwHash = await hashPassword('StrongPass!2026');
  await userRepo.create({
    publicId: 'usr_ux_staff',
    establishmentId: est.id,
    fullName: 'Desk Staff',
    email: 'staff@ux.local',
    passwordHash: pwHash,
    role: 'STAFF',
    now: nowIso,
  });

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

  const queueService = createQueueService({
    db,
    qrService,
    serviceRepo,
    tokenRepo,
    predictionRepo,
    realtimeEmitter: emitterProxy,
    nowFn: () => now,
  });
  const staffQueueService = createStaffQueueService({
    db,
    staffRepo,
    serviceRepo,
    tokenRepo,
    predictionRepo,
    queueService,
    realtimeEmitter: emitterProxy,
    nowFn: () => now,
  });

  const app = createApp(config, { checkDb: async () => true, authService, qrService, queueService, staffQueueService });
  const server = http.createServer(app);
  const realtime = createSocketServer({
    httpServer: server,
    config,
    authService,
    serviceRepo,
    tokenRepo,
    getCustomerTokenDto: (r) => queueService.buildCustomerTokenDto(r),
  });
  activeEmitter = realtime.emitter;

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function loginStaff() {
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: 'staff@ux.local', password: 'StrongPass!2026' }),
    });
    assert.equal(res.status, 200);
    return cookieHeader(res);
  }

  return {
    db,
    baseUrl,
    svcId,
    cnt1,
    regQr,
    queueService,
    loginStaff,
    setNow: (iso) => {
      now = new Date(iso);
    },
    close: async () => {
      server.closeAllConnections?.();
      await realtime.close();
      await new Promise((resolve) => server.close(resolve));
      closeDatabase(db);
    },
  };
}

test('computeDepartureGuidance returns HEAD BACK NOW for past/exact departure and handles timezone rollovers', () => {
  const now = new Date('2026-12-24T23:20:00.000Z');

  // Past departure: window starts in 10 min, travel buffer is 20 min -> 10 min in the past
  const past = computeDepartureGuidance({
    now,
    windowStartIso: '2026-12-24T23:30:00.000Z',
    travelTimeBufferMinutes: 20,
    timeZone: 'Asia/Kolkata',
  });
  assert.equal(past.shouldHeadBackNow, true);
  assert.equal(past.isPastOrNow, true);
  assert.equal(past.displayTimeLabel, 'HEAD BACK NOW');
  assert.equal(past.timeZone, 'Asia/Kolkata');

  // Exact boundary: window starts in 15 min, travel buffer is 15 min -> departure === now
  const exact = computeDepartureGuidance({
    now,
    windowStartIso: '2026-12-24T23:35:00.000Z',
    travelTimeBufferMinutes: 15,
    timeZone: 'Asia/Kolkata',
  });
  assert.equal(exact.shouldHeadBackNow, true);
  assert.equal(exact.isPastOrNow, true);
  assert.equal(exact.displayTimeLabel, 'HEAD BACK NOW');

  // Future departure crossing UTC midnight into Asia/Kolkata (+05:30):
  // window 2026-12-25T00:00:00Z - 10 min = 2026-12-24T23:50:00Z = 5:20 AM IST
  const istRollover = computeDepartureGuidance({
    now,
    windowStartIso: '2026-12-25T00:00:00.000Z',
    travelTimeBufferMinutes: 10,
    timeZone: 'Asia/Kolkata',
  });
  assert.equal(istRollover.shouldHeadBackNow, false);
  assert.equal(istRollover.isPastOrNow, false);
  assert.equal(istRollover.displayTimeLabel, '5:20 AM');
  assert.equal(istRollover.timeZone, 'Asia/Kolkata');

  // America/New_York (EST = UTC-5 in December):
  // 2026-12-24T23:50:00Z = 6:50 PM EST
  const nyTime = computeDepartureGuidance({
    now,
    windowStartIso: '2026-12-25T00:00:00.000Z',
    travelTimeBufferMinutes: 10,
    timeZone: 'America/New_York',
  });
  assert.equal(nyTime.shouldHeadBackNow, false);
  assert.equal(nyTime.displayTimeLabel, '6:50 PM');
  assert.equal(nyTime.timeZone, 'America/New_York');

  // Invalid timezone safely falls back to UTC
  const fallback = computeDepartureGuidance({
    now,
    windowStartIso: '2026-12-25T00:00:00.000Z',
    travelTimeBufferMinutes: 10,
    timeZone: 'Not/A_Timezone',
  });
  assert.equal(fallback.timeZone, 'UTC');
  assert.equal(fallback.displayTimeLabel, '11:50 PM');

  // Unavailable window
  const missing = computeDepartureGuidance({ now, windowStartIso: null, travelTimeBufferMinutes: 10 });
  assert.equal(missing.shouldHeadBackNow, false);
  assert.equal(missing.displayTimeLabel, null);
});

test('formatDelayShiftMessage formats windows in the establishment IANA timezone', () => {
  const msg = formatDelayShiftMessage({
    windowStartIso: '2026-12-24T23:50:00.000Z',
    windowEndIso: '2026-12-25T00:10:00.000Z',
    delayReason: 'Doctor attending emergency',
    timeZone: 'Asia/Kolkata',
  });
  assert.match(msg, /5:20 AM/);
  assert.match(msg, /5:40 AM/);
  assert.match(msg, /Asia\/Kolkata/);
  assert.match(msg, /Doctor attending emergency/);
  assert.doesNotMatch(msg, /11:50 PM/);
});

test('Client departureGuidance, queue progress, and call alert helpers match UX contract', () => {
  const nowMs = new Date('2026-12-24T23:20:00.000Z').getTime();

  const past = getDepartureGuidance({
    windowStartIso: '2026-12-24T23:30:00.000Z',
    travelTimeBufferMinutes: 15,
    timeZone: 'Asia/Kolkata',
    nowMs,
  });
  assert.deepEqual(past, { status: 'NOW', label: 'HEAD BACK NOW', formattedTime: null, timeZone: 'Asia/Kolkata' });

  const exact = getDepartureGuidance({
    windowStartIso: '2026-12-24T23:30:00.000Z',
    travelTimeBufferMinutes: 10,
    timeZone: 'Asia/Kolkata',
    nowMs,
  });
  assert.equal(exact.status, 'NOW');
  assert.equal(exact.label, 'HEAD BACK NOW');

  const later = getDepartureGuidance({
    windowStartIso: '2026-12-25T00:00:00.000Z',
    travelTimeBufferMinutes: 10,
    timeZone: 'Asia/Kolkata',
    nowMs,
  });
  assert.equal(later.status, 'LATER');
  assert.equal(later.label, '5:20 AM');

  const unavail = getDepartureGuidance({ windowStartIso: null, timeZone: 'UTC', nowMs });
  assert.equal(unavail.status, 'UNAVAILABLE');
  assert.equal(unavail.label, null);

  // Queue progress states
  assert.equal(computeQueueProgress({ status: 'WAITING' }).completedCount, 1);
  assert.equal(computeQueueProgress({ status: 'ARRIVED_VERIFIED' }).completedCount, 2);
  assert.equal(computeQueueProgress({ status: 'CALLED' }).tone, 'urgent');
  assert.equal(computeQueueProgress({ status: 'IN_SERVICE' }).activeIndex, 3);
  assert.equal(computeQueueProgress({ status: 'COMPLETED' }).completedCount, 4);
  assert.equal(computeQueueProgress({ status: 'CANCELLED' }).tone, 'closed');
  assert.equal(computeQueueProgress({ status: 'MISSED' }).tone, 'closed');
  assert.equal(computeQueueProgress({ status: 'ABSENT' }).tone, 'warn');

  // Call alert content
  assert.equal(getCallAlertContent({ status: 'WAITING' }), null);
  const called = getCallAlertContent({ status: 'CALLED', counter_label: 'Counter 1' });
  assert.equal(called.sticky, true);
  assert.equal(called.headline, 'YOUR TURN NOW');
  assert.equal(called.message, 'Please proceed to Counter 1');
  assert.equal(called.role, 'alert');
  assert.equal(called.ariaLive, 'assertive');

  const calledNoCounter = getCallAlertContent({ status: 'CALLED', counter_label: null });
  assert.equal(calledNoCounter.message, 'Please proceed to the service desk');

  assert.equal(getCallAlertContent({ status: 'IN_SERVICE', counter_label: 'Counter 1' }).sticky, true);
  assert.equal(getCallAlertContent({ status: 'COMPLETED' }).kind, 'COMPLETED');
  assert.equal(getCallAlertContent({ status: 'CANCELLED' }).kind, 'CANCELLED');
  assert.equal(getCallAlertContent({ status: 'ABSENT' }).kind, 'ABSENT');
  assert.equal(getCallAlertContent({ status: 'MISSED' }).kind, 'MISSED');
});

test('Live staff call, call cancellation, service completion, and timezone/server_now DTO updates work over Socket.IO', async () => {
  const env = await setupCustomerUxEnv({ timezone: 'Asia/Kolkata', initialNow: '2026-12-24T23:20:00.000Z' });
  const sockets = [];
  try {
    const reg = await env.queueService.registerToken({ qrToken: env.regQr.qr_token, serviceId: env.svcId });
    const trackingToken = reg.token.tracking_token;
    const row = await env.db.get('SELECT public_id FROM queue_tokens WHERE tracking_token = ?', [trackingToken]);

    // Check REST DTO includes establishment_timezone, server_now, and departure fields
    const dtoRes = await fetch(`${env.baseUrl}/api/v1/public/tokens/${trackingToken}`);
    assert.equal(dtoRes.status, 200);
    const dto = (await dtoRes.json()).data;
    assert.equal(dto.establishment_timezone, 'Asia/Kolkata');
    assert.equal(dto.server_now, '2026-12-24T23:20:00.000Z');
    assert.equal(typeof dto.should_head_back_now, 'boolean');

    // Increasing travel buffer past windowStart flips departure_recommendation to HEAD BACK NOW
    const prefRes = await fetch(`${env.baseUrl}/api/v1/public/tokens/${trackingToken}/preferences`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ travel_time_buffer_minutes: 45 }),
    });
    assert.equal(prefRes.status, 200);
    const prefDto = (await prefRes.json()).data;
    assert.equal(prefDto.should_head_back_now, true);
    assert.equal(prefDto.departure_recommendation, 'HEAD BACK NOW');

    // Connect customer Socket.IO client
    const sock = createClient(env.baseUrl, { transports: ['websocket'], forceNew: true });
    sockets.push(sock);
    await waitForEvent(sock, 'connect');
    const joinAck = await new Promise((r) => sock.emit('join:token', { tracking_token: trackingToken }, r));
    assert.equal(joinAck.ok, true);

    const staffCookie = await env.loginStaff();
    const post = (path, body = {}) =>
      fetch(`${env.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffCookie },
        body: JSON.stringify(body),
      });

    // Verify arrival then call -> immediate CALLED event with Counter 1 & TURN_CALLED notification
    assert.equal((await post(`/api/v1/staff/tokens/${row.public_id}/verify-arrival`, { reason: 'Present at desk' })).status, 200);

    const calledPromise = waitForTokenStatus(sock, 'CALLED');
    assert.equal((await post(`/api/v1/staff/services/${env.svcId}/call-next`, { counter_id: env.cnt1 })).status, 200);
    const calledPayload = await calledPromise;
    assert.equal(calledPayload.status, 'CALLED');
    assert.equal(calledPayload.counter_label, 'Counter 1');
    assert.equal(calledPayload.establishment_timezone, 'Asia/Kolkata');
    assert.ok(calledPayload.notifications.some((n) => n.notification_type === 'TURN_CALLED'));
    assert.equal(getCallAlertContent(calledPayload).headline, 'YOUR TURN NOW');
    assert.equal(getCallAlertContent(calledPayload).message, 'Please proceed to Counter 1');

    // Cancel active call -> clears urgent call alert via CANCELLED update
    const cancelledPromise = waitForTokenStatus(sock, 'CANCELLED');
    const cancelRes = await post(`/api/v1/staff/tokens/${row.public_id}/cancel`, { reason: 'Customer stepped out permanently' });
    assert.equal(cancelRes.status, 200);
    const cancelledPayload = await cancelledPromise;
    assert.equal(cancelledPayload.status, 'CANCELLED');
    assert.equal(getCallAlertContent(cancelledPayload).kind, 'CANCELLED');

    // Second token verifies IN_SERVICE -> COMPLETED live transitions
    const reg2 = await env.queueService.registerToken({ qrToken: env.regQr.qr_token, serviceId: env.svcId });
    const row2 = await env.db.get('SELECT public_id FROM queue_tokens WHERE tracking_token = ?', [reg2.token.tracking_token]);
    const sock2 = createClient(env.baseUrl, { transports: ['websocket'], forceNew: true });
    sockets.push(sock2);
    await waitForEvent(sock2, 'connect');
    await new Promise((r) => sock2.emit('join:token', { tracking_token: reg2.token.tracking_token }, r));

    assert.equal((await post(`/api/v1/staff/tokens/${row2.public_id}/verify-arrival`, { reason: 'Checked in' })).status, 200);
    assert.equal((await post(`/api/v1/staff/services/${env.svcId}/call-next`, { counter_id: env.cnt1 })).status, 200);

    const inServiceP = waitForTokenStatus(sock2, 'IN_SERVICE');
    assert.equal((await post(`/api/v1/staff/tokens/${row2.public_id}/start-service`)).status, 200);
    assert.equal((await inServiceP).status, 'IN_SERVICE');

    const completedP = waitForTokenStatus(sock2, 'COMPLETED');
    assert.equal((await post(`/api/v1/staff/tokens/${row2.public_id}/complete`)).status, 200);
    assert.equal((await completedP).status, 'COMPLETED');
  } finally {
    sockets.forEach((s) => s.disconnect());
    await env.close();
  }
});

test('Offline customer recovers CALLED state, counter_label, and server_now via reconnect + REST resync', async () => {
  const env = await setupCustomerUxEnv({ timezone: 'America/New_York', initialNow: '2026-12-24T15:00:00.000Z' });
  const sockets = [];
  try {
    const reg = await env.queueService.registerToken({ qrToken: env.regQr.qr_token, serviceId: env.svcId });
    const trackingToken = reg.token.tracking_token;
    const row = await env.db.get('SELECT public_id FROM queue_tokens WHERE tracking_token = ?', [trackingToken]);

    const sock = createClient(env.baseUrl, { transports: ['websocket'], forceNew: true });
    sockets.push(sock);
    await waitForEvent(sock, 'connect');
    await new Promise((r) => sock.emit('join:token', { tracking_token: trackingToken }, r));

    // Customer goes offline (disconnects)
    sock.disconnect();
    assert.equal(sock.connected, false);

    // While customer is offline, staff verifies arrival and calls token
    const staffCookie = await env.loginStaff();
    const post = (path, body = {}) =>
      fetch(`${env.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: staffCookie },
        body: JSON.stringify(body),
      });
    assert.equal((await post(`/api/v1/staff/tokens/${row.public_id}/verify-arrival`, { reason: 'Arrived offline' })).status, 200);
    env.setNow('2026-12-24T15:05:00.000Z');
    assert.equal((await post(`/api/v1/staff/services/${env.svcId}/call-next`, { counter_id: env.cnt1 })).status, 200);

    // Customer reconnects and resyncs via REST
    const resyncRes = await fetch(`${env.baseUrl}/api/v1/public/tokens/${trackingToken}`);
    assert.equal(resyncRes.status, 200);
    const resynced = (await resyncRes.json()).data;
    assert.equal(resynced.status, 'CALLED');
    assert.equal(resynced.counter_label, 'Counter 1');
    assert.equal(resynced.establishment_timezone, 'America/New_York');
    assert.equal(resynced.server_now, '2026-12-24T15:05:00.000Z');
    assert.equal(getCallAlertContent(resynced).headline, 'YOUR TURN NOW');
    assert.equal(getCallAlertContent(resynced).message, 'Please proceed to Counter 1');

    // Re-joining Socket.IO room succeeds cleanly after reconnect
    const sockReconnect = createClient(env.baseUrl, { transports: ['websocket'], forceNew: true });
    sockets.push(sockReconnect);
    await waitForEvent(sockReconnect, 'connect');
    const reAck = await new Promise((r) => sockReconnect.emit('join:token', { tracking_token: trackingToken }, r));
    assert.equal(reAck.ok, true);
  } finally {
    sockets.forEach((s) => s.disconnect());
    await env.close();
  }
});
