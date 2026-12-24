import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { io as ioClient } from '../../client/node_modules/socket.io-client/build/esm/index.js';
import { openDatabase, closeDatabase } from '../../server/src/db/client.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { createHealthRepository } from '../../server/src/repositories/healthRepository.js';
import { createUserRepository } from '../../server/src/repositories/userRepository.js';
import { createSessionRepository } from '../../server/src/repositories/sessionRepository.js';
import { createQrRepository } from '../../server/src/repositories/qrRepository.js';
import { createServiceRepository } from '../../server/src/repositories/serviceRepository.js';
import { createTokenRepository } from '../../server/src/repositories/tokenRepository.js';
import { createPredictionRepository } from '../../server/src/repositories/predictionRepository.js';
import { createStaffRepository } from '../../server/src/repositories/staffRepository.js';
import { createAdminRepository } from '../../server/src/repositories/adminRepository.js';
import { createAuthService } from '../../server/src/services/authService.js';
import { createQrService } from '../../server/src/services/qrService.js';
import { createQueueService } from '../../server/src/services/queueService.js';
import { createStaffQueueService } from '../../server/src/services/staffQueueService.js';
import { createAdminService } from '../../server/src/services/adminService.js';
import { hashPassword } from '../../server/src/services/passwordService.js';
import { createSocketServer } from '../../server/src/realtime/socketServer.js';
import { createApp } from '../../server/src/app.js';

function makeConfig(overrides = {}) {
  return {
    nodeEnv: 'test',
    isProduction: false,
    port: 0,
    databasePath: ':memory:',
    clientOrigin: 'http://localhost:5173',
    allowedOrigins: ['http://localhost:5173'],
    appPublicUrl: 'http://localhost:5173',
    sessionCookieName: 'ql_session',
    sessionTtlHours: 12,
    loginRateLimitWindowMs: 60000,
    loginRateLimitMaxAttempts: 5,
    trustProxy: false,
    logLevel: 'silent',
    ...overrides,
  };
}

async function setupFullStack(configOverrides = {}) {
  const config = makeConfig(configOverrides);
  const db = await openDatabase(':memory:');
  await runMigrations(db);

  const nowIso = new Date().toISOString();
  await db.run(
    `INSERT INTO establishments (public_id, name, category, timezone, is_active, created_at, updated_at)
     VALUES ('est_p9_a', 'Apex Clinic', 'CLINIC', 'UTC', 1, ?, ?)`,
    [nowIso, nowIso],
  );
  await db.run(
    `INSERT INTO establishments (public_id, name, category, timezone, is_active, created_at, updated_at)
     VALUES ('est_p9_b', 'Other Diagnostics', 'DIAGNOSTIC', 'UTC', 1, ?, ?)`,
    [nowIso, nowIso],
  );

  const estAId = (await db.get("SELECT id FROM establishments WHERE public_id = 'est_p9_a'")).id;
  const estBId = (await db.get("SELECT id FROM establishments WHERE public_id = 'est_p9_b'")).id;

  const userRepo = createUserRepository(db);
  const sessionRepo = createSessionRepository(db);
  const healthRepo = createHealthRepository(db);
  const qrRepo = createQrRepository(db);
  const serviceRepo = createServiceRepository(db);
  const tokenRepo = createTokenRepository(db);
  const predictionRepo = createPredictionRepository(db);
  const staffRepo = createStaffRepository(db);
  const adminRepo = createAdminRepository(db);

  const pwHash = await hashPassword('StrongPass!2026');
  await userRepo.create({
    publicId: `usr_${crypto.randomUUID()}`,
    establishmentId: estAId,
    fullName: 'Admin A',
    email: 'admin.a@test.local',
    passwordHash: pwHash,
    role: 'ADMIN',
    isActive: 1,
    now: nowIso,
  });
  await userRepo.create({
    publicId: `usr_${crypto.randomUUID()}`,
    establishmentId: estAId,
    fullName: 'Staff A',
    email: 'staff.a@test.local',
    passwordHash: pwHash,
    role: 'STAFF',
    isActive: 1,
    now: nowIso,
  });
  await userRepo.create({
    publicId: `usr_${crypto.randomUUID()}`,
    establishmentId: estBId,
    fullName: 'Admin B',
    email: 'admin.b@test.local',
    passwordHash: pwHash,
    role: 'ADMIN',
    isActive: 1,
    now: nowIso,
  });

  const authService = createAuthService({ config, userRepo, sessionRepo });
  const qrService = createQrService({ config, db, qrRepo, serviceRepo });

  // Mirror server.js emitterProxy so this test verifies all 3 broadcast methods forward properly!
  let activeEmitter = null;
  const emitterProxy = {
    emitTokenMutation(payload) {
      if (activeEmitter) activeEmitter.emitTokenMutation(payload);
    },
    emitPriorityAlert(payload) {
      if (activeEmitter) activeEmitter.emitPriorityAlert(payload);
    },
    emitCounterUpdated(payload) {
      if (activeEmitter) activeEmitter.emitCounterUpdated(payload);
    },
  };

  const queueService = createQueueService({
    db,
    qrService,
    serviceRepo,
    tokenRepo,
    predictionRepo,
    realtimeEmitter: emitterProxy,
  });
  const staffQueueService = createStaffQueueService({
    db,
    staffRepo,
    serviceRepo,
    tokenRepo,
    predictionRepo,
    queueService,
    realtimeEmitter: emitterProxy,
  });
  const adminService = createAdminService({ adminRepo, serviceRepo, userRepo, sessionRepo });

  const app = createApp(config, {
    checkDb: () => healthRepo.ping(),
    authService,
    qrService,
    queueService,
    staffQueueService,
    adminService,
  });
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
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function req(path, { method = 'GET', body, cookie, headers = {} } = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, headers: res.headers, json, text };
  }

  async function loginCookie(email, password = 'StrongPass!2026') {
    const res = await req('/api/v1/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(res.status, 200, `Login failed for ${email}: ${res.text}`);
    const setCookie = res.headers.get('set-cookie') || '';
    return { cookie: setCookie.split(';')[0], setCookie, body: res.json };
  }

  function connectSocket(cookie) {
    return new Promise((resolve, reject) => {
      const socket = ioClient(baseUrl, {
        transports: ['websocket'],
        extraHeaders: cookie ? { Cookie: cookie } : undefined,
        reconnection: false,
      });
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  }

  async function close() {
    server.closeAllConnections?.();
    await realtime.close();
    await new Promise((resolve) => server.close(resolve));
    closeDatabase(db);
  }

  return { db, estAId, estBId, req, loginCookie, connectSocket, close };
}

function waitForEvent(socket, eventName, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${eventName}`)), timeoutMs);
    socket.once(eventName, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

test('P9 Security: headers, CSP, HSTS (prod), oversized payload/password, CSRF without Origin, IP login spray', async () => {
  const prod = await setupFullStack({ nodeEnv: 'production', isProduction: true });
  try {
    const health = await prod.req('/api/v1/health');
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-frame-options'), 'DENY');
    assert.equal(health.headers.get('cross-origin-resource-policy'), 'same-site');
    assert.equal(health.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'");
    assert.match(health.headers.get('permissions-policy') || '', /camera=\(self\)/);
    assert.match(health.headers.get('strict-transport-security') || '', /max-age=31536000/);
    assert.equal(health.headers.get('x-powered-by'), null);

    // Production CSRF blocks cookie-authenticated state-changing request missing Origin and Referer
    const adminSession = await prod.loginCookie('admin.a@test.local');
    assert.match(adminSession.setCookie, /HttpOnly/i);
    assert.match(adminSession.setCookie, /Secure/i);
    assert.match(adminSession.setCookie, /SameSite=Lax/i);
    const csrfBlocked = await prod.req('/api/v1/admin/departments', {
      method: 'POST',
      cookie: adminSession.cookie,
      body: { name: 'Should Block' },
    });
    assert.equal(csrfBlocked.status, 403);
    assert.equal(csrfBlocked.json.error.code, 'CSRF_ORIGIN_REQUIRED');

    // Forged cookie returns 401 cleanly
    const forged = await prod.req('/api/v1/auth/me', { cookie: 'ql_session=forged_token_value_123456' });
    assert.equal(forged.status, 401);

    // Oversized password (>128 chars) returns generic 401 (prevents scrypt DoS)
    const hugePw = await prod.req('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'admin.a@test.local', password: 'A'.repeat(500) },
    });
    assert.equal(hugePw.status, 401);
    assert.equal(hugePw.json.error.code, 'INVALID_CREDENTIALS');

    // Oversized JSON body returns 413
    const hugeBody = await prod.req('/api/v1/public/tokens', {
      method: 'POST',
      body: { customer_name: 'x'.repeat(120 * 1024) },
    });
    assert.equal(hugeBody.status, 413);
    assert.equal(hugeBody.json.error.code, 'PAYLOAD_TOO_LARGE');
  } finally {
    await prod.close();
  }

  // IP-level login spray limiter triggers 429 even across distinct emails
  const spray = await setupFullStack({ loginRateLimitMaxAttempts: 2 });
  try {
    let saw429 = false;
    for (let i = 0; i < 30; i += 1) {
      const res = await spray.req('/api/v1/auth/login', {
        method: 'POST',
        body: { email: `spray${i}@test.local`, password: 'WrongPassword1!' },
      });
      if (res.status === 429) {
        saw429 = true;
        assert.ok(res.headers.get('retry-after'));
        break;
      }
    }
    assert.equal(saw429, true, 'Expected IP-level rate limiter to trigger 429 across distinct emails');
  } finally {
    await spray.close();
  }
});

test('P9 Security: SQLi/XSS input handling, validation guards, zero-data analytics & secret leak audit', async () => {
  const env = await setupFullStack();
  try {
    const admin = await env.loginCookie('admin.a@test.local');
    const staff = await env.loginCookie('staff.a@test.local');

    // Zero-data analytics must return null percentages (never NaN)
    const emptyStats = await env.req('/api/v1/admin/analytics/summary', { cookie: admin.cookie });
    assert.equal(emptyStats.status, 200);
    assert.equal(emptyStats.json.data.total_issued, 0);
    assert.equal(emptyStats.json.data.absent_missed_rate_pct, null);
    assert.equal(emptyStats.json.data.verified_before_call_pct, null);
    assert.equal(emptyStats.json.data.return_window_hit_rate_pct, null);
    assert.equal(emptyStats.json.data.average_service_minutes, null);

    // Invalid timezone rejected
    const badTz = await env.req('/api/v1/admin/establishment', {
      method: 'PATCH',
      cookie: admin.cookie,
      body: { timezone: 'Mars/Olympus_Mons' },
    });
    assert.equal(badTz.status, 400);

    // Invalid staff email / oversized password rejected
    const badEmail = await env.req('/api/v1/admin/staff', {
      method: 'POST',
      cookie: admin.cookie,
      body: { full_name: 'Bad', email: 'not-an-email', password: 'StrongPassword1!' },
    });
    assert.equal(badEmail.status, 400);

    const longStaffPw = await env.req('/api/v1/admin/staff', {
      method: 'POST',
      cookie: admin.cookie,
      body: { full_name: 'Long', email: 'long@test.local', password: 'P'.repeat(200) },
    });
    assert.equal(longStaffPw.status, 400);

    // Duplicate department name on update returns 409
    const d1 = await env.req('/api/v1/admin/departments', {
      method: 'POST',
      cookie: admin.cookie,
      body: { name: 'General Medicine' },
    });
    const d2 = await env.req('/api/v1/admin/departments', {
      method: 'POST',
      cookie: admin.cookie,
      body: { name: 'Cardiology' },
    });
    const dupRename = await env.req(`/api/v1/admin/departments/${d2.json.data.id}`, {
      method: 'PATCH',
      cookie: admin.cookie,
      body: { name: 'General Medicine' },
    });
    assert.equal(dupRename.status, 409);

    // SQLi & XSS payloads stored safely without executing or breaking schema
    const svc = await env.req(`/api/v1/admin/departments/${d1.json.data.id}/services`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { name: "Checkup' OR 1=1 --", token_prefix: 'CHK', default_service_minutes: 10 },
    });
    assert.equal(svc.status, 201);

    const regQr = await env.req('/api/v1/admin/qr-codes', {
      method: 'POST',
      cookie: admin.cookie,
      body: { qr_type: 'REGISTRATION', label: 'Entrance' },
    });
    assert.equal(regQr.status, 201);
    assert.ok(regQr.json.data.data_url.startsWith('data:image/png;base64,'));

    const xssRes = await env.req('/api/v1/public/tokens', {
      method: 'POST',
      body: {
        qr_token: regQr.json.data.qr_token,
        service_id: svc.json.data.id,
        customer_name: "<script>alert(1)</script>' OR 1=1 --",
      },
    });
    assert.equal(xssRes.status, 201);
    assert.equal(xssRes.json.data.customer_name, "<script>alert(1)</script>' OR 1=1 --");
    assert.equal((await env.db.get('SELECT COUNT(*) AS c FROM queue_tokens')).c, 1);

    // Staff queue and Admin staff endpoints must NEVER leak tracking_token, password_hash, or token_hash
    const staffQueue = await env.req(`/api/v1/staff/services/${svc.json.data.id}/queue`, { cookie: staff.cookie });
    assert.equal(staffQueue.status, 200);
    assert.ok(!staffQueue.text.includes('tracking_token'));
    assert.ok(!staffQueue.text.includes('password_hash'));
    assert.ok(!staffQueue.text.includes('token_hash'));

    const staffList = await env.req('/api/v1/admin/staff', { cookie: admin.cookie });
    assert.equal(staffList.status, 200);
    assert.ok(!staffList.text.includes('password_hash'));
    assert.ok(!staffList.text.includes('token_hash'));

    // Extreme/negative limit clamped safely on priority audit
    const auditClamp = await env.req('/api/v1/admin/analytics/priority-audit?limit=-999', { cookie: admin.cookie });
    assert.equal(auditClamp.status, 200);
    assert.deepEqual(auditClamp.json.data, []);

    // Customer/unauthenticated & Staff RBAC boundaries
    assert.equal((await env.req('/api/v1/admin/establishment')).status, 401);
    assert.equal((await env.req('/api/v1/admin/establishment', { cookie: staff.cookie })).status, 403);
    assert.equal((await env.req('/api/v1/admin/qr-codes', { cookie: staff.cookie })).status, 403);
    assert.equal((await env.req(`/api/v1/staff/services/${svc.json.data.id}/queue`)).status, 401);
  } finally {
    await env.close();
  }
});

test('P9 E2E: full dual-QR -> Socket.IO (incl. counter & priority alerts) -> staff lifecycle -> admin analytics', async () => {
  const env = await setupFullStack();
  const sockets = [];
  try {
    const admin = await env.loginCookie('admin.a@test.local');
    const staff = await env.loginCookie('staff.a@test.local');

    // Admin provisions department, service, 2 counters, and dual QRs
    const dept = (await env.req('/api/v1/admin/departments', {
      method: 'POST',
      cookie: admin.cookie,
      body: { name: 'Outpatient' },
    })).json.data;
    const svc = (await env.req(`/api/v1/admin/departments/${dept.id}/services`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { name: 'General Consultation', token_prefix: 'GC', default_service_minutes: 10 },
    })).json.data;
    const counter1 = (await env.req(`/api/v1/admin/services/${svc.id}/counters`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { label: 'Room 1' },
    })).json.data;
    const counter2 = (await env.req(`/api/v1/admin/services/${svc.id}/counters`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { label: 'Room 2' },
    })).json.data;

    const regQr = (await env.req('/api/v1/admin/qr-codes', {
      method: 'POST',
      cookie: admin.cookie,
      body: { qr_type: 'REGISTRATION', label: 'Main Lobby Stand' },
    })).json.data;
    const arrQr = (await env.req('/api/v1/admin/qr-codes', {
      method: 'POST',
      cookie: admin.cookie,
      body: { qr_type: 'ARRIVAL_VERIFICATION', label: 'Check-In Desk' },
    })).json.data;

    // Customer scans REGISTRATION QR with 0 active counters -> window must be null (safe paused state)
    const zeroCounterReg = await env.req('/api/v1/public/tokens', {
      method: 'POST',
      body: {
        qr_token: regQr.qr_token,
        service_id: svc.id,
        customer_name: 'Alice',
        travel_time_buffer_minutes: 10,
      },
    });
    assert.equal(zeroCounterReg.status, 201);
    assert.equal(zeroCounterReg.json.data.active_counters, 0);
    assert.equal(zeroCounterReg.json.data.estimated_return_window_start, null);
    assert.equal(zeroCounterReg.json.data.estimated_return_window_end, null);
    const aliceTrack = zeroCounterReg.json.data.tracking_token;

    // Connect customer, staff, and admin sockets
    const custSock = await env.connectSocket();
    const staffSock = await env.connectSocket(staff.cookie);
    const adminSock = await env.connectSocket(admin.cookie);
    sockets.push(custSock, staffSock, adminSock);

    const joinCust = await new Promise((r) => custSock.emit('join:token', { tracking_token: aliceTrack }, r));
    assert.equal(joinCust.ok, true);
    const joinStaff = await new Promise((r) => staffSock.emit('join:staff_service', { service_id: svc.id }, r));
    assert.equal(joinStaff.ok, true);
    const joinAdmin = await new Promise((r) => adminSock.emit('join:admin_establishment', {}, r));
    assert.equal(joinAdmin.ok, true);

    // Staff activates counter1 — verifies emitterProxy forwards counter:updated in server.js topology!
    const counterEvtPromise = waitForEvent(staffSock, 'counter:updated');
    const c1Act = await env.req(`/api/v1/staff/counters/${counter1.id}/status`, {
      method: 'PATCH',
      cookie: staff.cookie,
      body: { status: 'ACTIVE' },
    });
    assert.equal(c1Act.status, 200);
    const counterEvt = await counterEvtPromise;
    assert.equal(counterEvt.counter.status, 'ACTIVE');
    assert.equal(counterEvt.counter.label, 'Room 1');

    // Second customer joins & updates travel buffer
    const bobRes = await env.req('/api/v1/public/tokens', {
      method: 'POST',
      body: { qr_token: regQr.qr_token, service_id: svc.id, customer_name: 'Bob', travel_time_buffer_minutes: 5 },
    });
    assert.equal(bobRes.status, 201);
    assert.ok(bobRes.json.data.estimated_return_window_start);
    const prefRes = await env.req(`/api/v1/public/tokens/${bobRes.json.data.tracking_token}/preferences`, {
      method: 'PATCH',
      body: { travel_time_buffer_minutes: 20 },
    });
    assert.equal(prefRes.status, 200);
    assert.equal(prefRes.json.data.travel_time_buffer_minutes, 20);

    // Customer verifies arrival via ARRIVAL_VERIFICATION QR -> staff receives delta
    const staffDeltaPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for ARRIVAL_VERIFIED delta')), 3000);
      function onDelta(evt) {
        if (evt.action === 'ARRIVAL_VERIFIED') {
          clearTimeout(timer);
          staffSock.off('queue:snapshot_delta', onDelta);
          resolve(evt);
        }
      }
      staffSock.on('queue:snapshot_delta', onDelta);
    });
    const arrRes = await env.req(`/api/v1/public/tokens/${aliceTrack}/verify-arrival`, {
      method: 'POST',
      body: { qr_token: arrQr.qr_token },
    });
    assert.equal(arrRes.status, 200);
    assert.equal(arrRes.json.data.status, 'ARRIVED_VERIFIED');
    const staffDelta = await staffDeltaPromise;
    assert.equal(staffDelta.token.status, 'ARRIVED_VERIFIED');
    assert.ok(!('tracking_token' in staffDelta.token), 'Staff delta must not leak raw tracking_token');

    // Staff elevates Bob to EMERGENCY — verifies emitterProxy forwards priority:alert to BOTH staff & admin!
    const qTokens = (await env.req(`/api/v1/staff/services/${svc.id}/queue`, { cookie: staff.cookie })).json.data.tokens;
    const bobPublicId = qTokens.find((t) => t.customer_name === 'Bob').public_id;
    const staffPrioPromise = waitForEvent(staffSock, 'priority:alert');
    const adminPrioPromise = waitForEvent(adminSock, 'priority:alert');
    const prioRes = await env.req(`/api/v1/staff/tokens/${bobPublicId}/priority`, {
      method: 'PATCH',
      cookie: staff.cookie,
      body: { priority_level: 'EMERGENCY', reason_category: 'MEDICAL_EMERGENCY', reason_note: 'Chest pain' },
    });
    assert.equal(prioRes.status, 200);
    const staffPrio = await staffPrioPromise;
    const adminPrio = await adminPrioPromise;
    assert.equal(staffPrio.new_priority, 'EMERGENCY');
    assert.equal(adminPrio.reason_category, 'MEDICAL_EMERGENCY');

    // Verify Bob's arrival via Arrival QR so both Alice and Bob are ARRIVED_VERIFIED before concurrent Call Next
    const bobArrRes = await env.req(`/api/v1/public/tokens/${bobRes.json.data.tracking_token}/verify-arrival`, {
      method: 'POST',
      body: { qr_token: arrQr.qr_token },
    });
    assert.equal(bobArrRes.status, 200);

    // Staff activates counter2 & calls next concurrently for BOTH counters -> zero double assignment!
    await env.req(`/api/v1/staff/counters/${counter2.id}/status`, {
      method: 'PATCH',
      cookie: staff.cookie,
      body: { status: 'ACTIVE' },
    });
    const [call1, call2] = await Promise.all([
      env.req(`/api/v1/staff/services/${svc.id}/call-next`, { method: 'POST', cookie: staff.cookie, body: { counter_id: counter1.id } }),
      env.req(`/api/v1/staff/services/${svc.id}/call-next`, { method: 'POST', cookie: staff.cookie, body: { counter_id: counter2.id } }),
    ]);
    assert.equal(call1.status, 200);
    assert.equal(call2.status, 200);
    assert.notEqual(call1.json.data.public_id, call2.json.data.public_id, 'Concurrent Call Next must never double-assign');
    // Verified EMERGENCY Bob must be called first!
    assert.equal(call1.json.data.public_id, bobPublicId);

    // Illegal transition guard: CALLED -> COMPLETED directly returns 409
    const alicePublicId = qTokens.find((t) => t.customer_name === 'Alice').public_id;
    assert.equal(
      (await env.req(`/api/v1/staff/tokens/${alicePublicId}/complete`, { method: 'POST', cookie: staff.cookie })).status,
      409,
    );

    // Valid transition: start -> complete
    assert.equal(
      (await env.req(`/api/v1/staff/tokens/${alicePublicId}/start-service`, { method: 'POST', cookie: staff.cookie })).status,
      200,
    );
    assert.equal(
      (await env.req(`/api/v1/staff/tokens/${alicePublicId}/complete`, { method: 'POST', cookie: staff.cookie })).status,
      200,
    );

    // Closed token guards: COMPLETED cannot be verified, called, cancelled, or re-started
    assert.equal(
      (await env.req(`/api/v1/staff/tokens/${alicePublicId}/verify-arrival`, { method: 'POST', cookie: staff.cookie, body: { reason: 'Late retry' } })).status,
      409,
    );
    assert.equal(
      (await env.req(`/api/v1/staff/tokens/${alicePublicId}/cancel`, { method: 'POST', cookie: staff.cookie, body: { reason: 'Too late' } })).status,
      409,
    );
    assert.equal(
      (await env.req(`/api/v1/public/tokens/${aliceTrack}/verify-arrival`, { method: 'POST', body: { qr_token: arrQr.qr_token } })).status,
      409,
    );

    // Admin analytics & priority audit reflect the completed E2E journey accurately
    const summary = (await env.req('/api/v1/admin/analytics/summary', { cookie: admin.cookie })).json.data;
    assert.equal(summary.total_issued, 2);
    assert.equal(summary.completed_count, 1);
    assert.equal(summary.priority_override_count, 1);
    assert.equal(summary.verified_before_call_pct, 100);

    const peak = (await env.req('/api/v1/admin/analytics/peak-hours', { cookie: admin.cookie })).json.data;
    assert.ok(peak.length >= 1);
    const audit = (await env.req('/api/v1/admin/analytics/priority-audit', { cookie: admin.cookie })).json.data;
    assert.equal(audit.length, 1);
    assert.equal(audit[0].new_priority, 'EMERGENCY');
  } finally {
    for (const s of sockets) s.close();
    await env.close();
  }
});

test('P9 Reliability: 20 concurrent registrations produce 20 unique tokens + read limiter protects tracking endpoint', async () => {
  const env = await setupFullStack();
  try {
    const admin = await env.loginCookie('admin.a@test.local');
    const dept = (await env.req('/api/v1/admin/departments', {
      method: 'POST',
      cookie: admin.cookie,
      body: { name: 'Lab' },
    })).json.data;
    const svc = (await env.req(`/api/v1/admin/departments/${dept.id}/services`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { name: 'Blood Test', token_prefix: 'BT', default_service_minutes: 5 },
    })).json.data;
    const regQr = (await env.req('/api/v1/admin/qr-codes', {
      method: 'POST',
      cookie: admin.cookie,
      body: { qr_type: 'REGISTRATION', label: 'Lab Stand' },
    })).json.data;

    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        env.req('/api/v1/public/tokens', {
          method: 'POST',
          body: { qr_token: regQr.qr_token, service_id: svc.id, customer_name: `Visitor ${i + 1}` },
        }),
      ),
    );
    assert.ok(results.every((r) => r.status === 201));
    const codes = new Set(results.map((r) => r.json.data.token_code));
    const tracks = new Set(results.map((r) => r.json.data.tracking_token));
    assert.equal(codes.size, 20);
    assert.equal(tracks.size, 20);

    // 21st registration in the same minute from same IP hits registerLimiter (429)
    const throttled = await env.req('/api/v1/public/tokens', {
      method: 'POST',
      body: { qr_token: regQr.qr_token, service_id: svc.id, customer_name: 'Visitor 21' },
    });
    assert.equal(throttled.status, 429);

    // Read rate limiter protects GET /api/v1/public/tokens/:trackingToken
    let hit429 = false;
    for (let i = 0; i < 130; i += 1) {
      const r = await env.req('/api/v1/public/tokens/trk_invalid_probing_token_00000000');
      if (r.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true, 'Expected read limiter to trigger 429 under rapid probing');
  } finally {
    await env.close();
  }
});

test('P9 Reliability: idempotency replay and cross-establishment isolation on every staff/admin route', async () => {
  const env = await setupFullStack();
  try {
    const adminA = await env.loginCookie('admin.a@test.local');
    const adminB = await env.loginCookie('admin.b@test.local');
    const staffA = await env.loginCookie('staff.a@test.local');

    const deptA = (await env.req('/api/v1/admin/departments', {
      method: 'POST',
      cookie: adminA.cookie,
      body: { name: 'General A' },
    })).json.data;
    const svcA = (await env.req(`/api/v1/admin/departments/${deptA.id}/services`, {
      method: 'POST',
      cookie: adminA.cookie,
      body: { name: 'Consult A', token_prefix: 'CA', default_service_minutes: 8 },
    })).json.data;
    const qrA = (await env.req('/api/v1/admin/qr-codes', {
      method: 'POST',
      cookie: adminA.cookie,
      body: { qr_type: 'REGISTRATION', label: 'A Entrance' },
    })).json.data;

    // Idempotency replay returns 200 duplicate without issuing a second token
    const key = 'idemp_p9_unique_replay_key';
    const first = await env.req('/api/v1/public/tokens', {
      method: 'POST',
      body: { qr_token: qrA.qr_token, service_id: svcA.id, idempotency_key: key },
    });
    const second = await env.req('/api/v1/public/tokens', {
      method: 'POST',
      body: { qr_token: qrA.qr_token, service_id: svcA.id, idempotency_key: key },
    });
    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal(second.json.meta.duplicate, true);
    assert.equal(first.json.data.token_code, second.json.data.token_code);

    const tokA = (await env.req(`/api/v1/staff/services/${svcA.id}/queue`, { cookie: staffA.cookie })).json.data.tokens[0];

    // Admin B (different establishment) cannot view or mutate A's services, tokens, or QR codes
    assert.equal((await env.req(`/api/v1/staff/services/${svcA.id}/queue`, { cookie: adminB.cookie })).status, 403);
    assert.equal((await env.req(`/api/v1/staff/tokens/${tokA.public_id}/call`, { method: 'POST', cookie: adminB.cookie })).status, 404);
    assert.equal((await env.req(`/api/v1/staff/tokens/${tokA.public_id}/verify-arrival`, { method: 'POST', cookie: adminB.cookie, body: { reason: 'Cross venue' } })).status, 404);
    assert.equal((await env.req(`/api/v1/admin/services/${svcA.id}`, { method: 'PATCH', cookie: adminB.cookie, body: { name: 'Hijack' } })).status, 404);
    assert.equal((await env.req(`/api/v1/admin/qr-codes/${qrA.id}/revoke`, { method: 'PATCH', cookie: adminB.cookie })).status, 404);
    assert.equal((await env.req(`/api/v1/staff/services/${svcA.id}/delay`, { method: 'POST', cookie: adminB.cookie, body: { delay_minutes: 30 } })).status, 403);
  } finally {
    await env.close();
  }
});
