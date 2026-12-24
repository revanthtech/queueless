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
import { hashPassword } from '../../server/src/services/passwordService.js';
import { createAuthService } from '../../server/src/services/authService.js';
import { createQrService } from '../../server/src/services/qrService.js';
import { createQueueService } from '../../server/src/services/queueService.js';
import { createSocketServer } from '../../server/src/realtime/socketServer.js';
import { createApp } from '../../server/src/app.js';
import { shouldAcceptRealtimeEvent } from '../../client/src/utils/realtimeDedupe.js';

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
    socket.emit(eventName, payload, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

async function connectSocket(baseUrl, cookie = '') {
  const socket = createClient(baseUrl, {
    transports: ['websocket'],
    forceNew: true,
    reconnection: true,
    reconnectionDelay: 100,
    extraHeaders: cookie ? { Cookie: cookie } : undefined,
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 2000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
  return socket;
}

async function setupRealtimeEnv() {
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

  const estA = await estRepo.create({ publicId: 'est_a', name: 'Clinic A', category: 'CLINIC', timezone: 'Asia/Kolkata', now: nowIso });
  const estB = await estRepo.create({ publicId: 'est_b', name: 'Clinic B', category: 'CLINIC', timezone: 'Asia/Kolkata', now: nowIso });

  const deptA = (await db.run('INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [estA.id, 'OPD', nowIso, nowIso])).lastInsertRowid;
  const svcA = (await db.run('INSERT INTO services (department_id, name, token_prefix, default_service_minutes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [deptA, 'General Consult', 'OPD', 10, nowIso, nowIso])).lastInsertRowid;
  await db.run("INSERT INTO service_counters (service_id, label, status, is_active, updated_at) VALUES (?, 'Room 1', 'ACTIVE', 1, ?)", [svcA, nowIso]);
  await db.run('INSERT INTO queue_settings (establishment_id, service_id, updated_at) VALUES (?, NULL, ?)', [estA.id, nowIso]);

  const deptB = (await db.run('INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [estB.id, 'Lab', nowIso, nowIso])).lastInsertRowid;
  const svcB = (await db.run('INSERT INTO services (department_id, name, token_prefix, default_service_minutes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [deptB, 'Blood Test', 'LAB', 8, nowIso, nowIso])).lastInsertRowid;

  const regQrA = await qrRepo.create({ establishmentId: estA.id, qrToken: 'reg_rt_clinic_a_0001', qrType: 'REGISTRATION', label: 'Gate A', now: nowIso });
  const arrQrA = await qrRepo.create({ establishmentId: estA.id, qrToken: 'arr_rt_clinic_a_0001', qrType: 'ARRIVAL_VERIFICATION', label: 'Desk A', now: nowIso });

  const pwHash = await hashPassword('StrongPass!2026');
  await userRepo.create({ publicId: 'usr_stf_a', establishmentId: estA.id, fullName: 'Staff A', email: 'staff@a.local', passwordHash: pwHash, role: 'STAFF', now: nowIso });
  await userRepo.create({ publicId: 'usr_adm_a', establishmentId: estA.id, fullName: 'Admin A', email: 'admin@a.local', passwordHash: pwHash, role: 'ADMIN', now: nowIso });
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
    async emitTokenMutation(p) {
      if (activeEmitter) await activeEmitter.emitTokenMutation(p);
    },
  };
  const queueService = createQueueService({
    db,
    qrService,
    serviceRepo,
    tokenRepo,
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
    estA,
    estB,
    svcA,
    svcB,
    regQrA,
    arrQrA,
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

test('Authorized live updates deliver to customer, sanitized public summary, staff, and admin rooms with zero leaks', async () => {
  const env = await setupRealtimeEnv();
  const sockets = [];
  try {
    const tokenA = (await env.queueService.registerToken({
      qrToken: env.regQrA.qr_token,
      serviceId: env.svcA,
      customerName: 'Secret Name A',
    })).token;
    const tokenB = (await env.queueService.registerToken({
      qrToken: env.regQrA.qr_token,
      serviceId: env.svcA,
      customerName: 'Secret Name B',
    })).token;

    const staffCookie = await env.loginCookie('staff@a.local');
    const adminCookie = await env.loginCookie('admin@a.local');

    const custASock = await connectSocket(env.baseUrl);
    const custBSock = await connectSocket(env.baseUrl);
    const staffSock = await connectSocket(env.baseUrl, staffCookie);
    const adminSock = await connectSocket(env.baseUrl, adminCookie);
    sockets.push(custASock, custBSock, staffSock, adminSock);

    assert.equal((await emitWithAck(custASock, 'join:token', { tracking_token: tokenA.tracking_token })).ok, true);
    assert.equal((await emitWithAck(custBSock, 'join:token', { tracking_token: tokenB.tracking_token })).ok, true);
    assert.equal((await emitWithAck(staffSock, 'join:staff_service', { service_id: env.svcA })).ok, true);
    assert.equal((await emitWithAck(adminSock, 'join:admin_establishment', {})).ok, true);

    let bGotPrivateUpdate = false;
    custBSock.on('token:updated', () => {
      bGotPrivateUpdate = true;
    });

    const tokenUpdatedP = waitForEvent(custASock, 'token:updated');
    const notifP = waitForEvent(custASock, 'notification:created');
    const summaryBP = waitForEvent(custBSock, 'service:summary_updated');
    const staffDeltaP = waitForEvent(staffSock, 'queue:snapshot_delta');
    const adminTickP = waitForEvent(adminSock, 'analytics:tick');

    const verifyRes = await fetch(`${env.baseUrl}/api/v1/public/tokens/${tokenA.tracking_token}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ qr_token: env.arrQrA.qr_token }),
    });
    assert.equal(verifyRes.status, 200);

    const [updatedA, notifA, summaryB, staffDelta, adminTick] = await Promise.all([
      tokenUpdatedP,
      notifP,
      summaryBP,
      staffDeltaP,
      adminTickP,
    ]);

    assert.equal(updatedA.token_code, tokenA.token_code);
    assert.equal(updatedA.status, 'ARRIVED_VERIFIED');
    assert.ok(updatedA.event_id && updatedA.seq >= 1);
    assert.equal(notifA.notification_type, 'ARRIVAL_VERIFIED');

    const summaryJson = JSON.stringify(summaryB);
    assert.ok(!summaryJson.includes('Secret Name A'));
    assert.ok(!summaryJson.includes(tokenA.tracking_token));
    assert.equal(summaryB.service_id, env.svcA);

    const staffJson = JSON.stringify(staffDelta);
    assert.ok(!staffJson.includes(tokenA.tracking_token));
    assert.equal(staffDelta.token.status, 'ARRIVED_VERIFIED');

    assert.equal(adminTick.action, 'ARRIVAL_VERIFIED');
    assert.equal(bGotPrivateUpdate, false);
  } finally {
    sockets.forEach((s) => s.disconnect());
    await env.close();
  }
});

test('Unauthorized and cross-establishment room subscriptions are strictly denied', async () => {
  const env = await setupRealtimeEnv();
  const sockets = [];
  try {
    const anonSock = await connectSocket(env.baseUrl);
    const staffACookie = await env.loginCookie('staff@a.local');
    const adminACookie = await env.loginCookie('admin@a.local');
    const staffASock = await connectSocket(env.baseUrl, staffACookie);
    const adminASock = await connectSocket(env.baseUrl, adminACookie);
    sockets.push(anonSock, staffASock, adminASock);

    assert.equal((await emitWithAck(anonSock, 'join:staff_service', { service_id: env.svcA })).error.code, 'UNAUTHENTICATED');
    assert.equal((await emitWithAck(anonSock, 'join:admin_establishment', {})).error.code, 'UNAUTHENTICATED');
    assert.equal((await emitWithAck(anonSock, 'join:token', { tracking_token: '1' })).error.code, 'INVALID_TRACKING_TOKEN');

    assert.equal((await emitWithAck(staffASock, 'join:admin_establishment', {})).error.code, 'FORBIDDEN');
    assert.equal(
      (await emitWithAck(staffASock, 'join:staff_service', { service_id: env.svcB })).error.code,
      'ESTABLISHMENT_SCOPE_DENIED',
    );
    assert.equal(
      (await emitWithAck(adminASock, 'join:admin_establishment', { establishment_id: env.estB.id })).error.code,
      'ESTABLISHMENT_SCOPE_DENIED',
    );
  } finally {
    sockets.forEach((s) => s.disconnect());
    await env.close();
  }
});

test('Failed registration emits zero Socket.IO events and reconnect + REST resync recovers latest state', async () => {
  const env = await setupRealtimeEnv();
  const sockets = [];
  try {
    const token = (await env.queueService.registerToken({
      qrToken: env.regQrA.qr_token,
      serviceId: env.svcA,
    })).token;

    const staffCookie = await env.loginCookie('staff@a.local');
    const staffSock = await connectSocket(env.baseUrl, staffCookie);
    const custSock = await connectSocket(env.baseUrl);
    sockets.push(staffSock, custSock);

    assert.equal((await emitWithAck(staffSock, 'join:staff_service', { service_id: env.svcA })).ok, true);
    assert.equal((await emitWithAck(custSock, 'join:token', { tracking_token: token.tracking_token })).ok, true);

    let spuriousEvents = 0;
    staffSock.on('queue:snapshot_delta', () => {
      spuriousEvents += 1;
    });

    await assert.rejects(() =>
      env.queueService.registerToken({ qrToken: env.regQrA.qr_token, serviceId: env.svcB }),
    );
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(spuriousEvents, 0);

    custSock.disconnect();
    await env.queueService.verifyArrival({ rawTrackingToken: token.tracking_token, qrToken: env.arrQrA.qr_token });

    await new Promise((resolve) => {
      custSock.once('connect', resolve);
      custSock.connect();
    });
    const joinAck = await emitWithAck(custSock, 'join:token', { tracking_token: token.tracking_token });
    assert.equal(joinAck.ok, true);
    const restRes = await fetch(`${env.baseUrl}/api/v1/public/tokens/${token.tracking_token}`);
    const restBody = await restRes.json();
    assert.equal(restBody.data.status, 'ARRIVED_VERIFIED');
  } finally {
    sockets.forEach((s) => s.disconnect());
    await env.close();
  }
});

test('shouldAcceptRealtimeEvent rejects duplicate event_ids and stale sequence numbers', () => {
  const state = { lastSeq: new Map(), seenIds: new Set() };
  assert.equal(shouldAcceptRealtimeEvent(state, 'token', { event_id: 'e1', seq: 2 }), true);
  assert.equal(shouldAcceptRealtimeEvent(state, 'token', { event_id: 'e1', seq: 3 }), false);
  assert.equal(shouldAcceptRealtimeEvent(state, 'token', { event_id: 'e2', seq: 2 }), false);
  assert.equal(shouldAcceptRealtimeEvent(state, 'token', { event_id: 'e3', seq: 1 }), false);
  assert.equal(shouldAcceptRealtimeEvent(state, 'token', { event_id: 'e4', seq: 3 }), true);
});
