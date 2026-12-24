import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { loadConfig } from '../../server/src/config/env.js';
import { openDatabase, closeDatabase } from '../../server/src/db/client.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { createEstablishmentRepository } from '../../server/src/repositories/establishmentRepository.js';
import { createUserRepository } from '../../server/src/repositories/userRepository.js';
import { createSessionRepository } from '../../server/src/repositories/sessionRepository.js';
import { createQrRepository } from '../../server/src/repositories/qrRepository.js';
import { createServiceRepository } from '../../server/src/repositories/serviceRepository.js';
import { hashPassword } from '../../server/src/services/passwordService.js';
import { createAuthService } from '../../server/src/services/authService.js';
import { createQrService } from '../../server/src/services/qrService.js';
import { createApp } from '../../server/src/app.js';

function cookieFrom(res, name = 'ql_session') {
  const header = res.headers.get('set-cookie') || '';
  const m = header.match(new RegExp(`${name}=([^;]+)`));
  return m ? `${name}=${m[1]}` : '';
}

async function setupQrTestEnv() {
  const db = openDatabase(':memory:');
  runMigrations(db);
  let now = new Date('2026-12-24T10:00:00.000Z');
  const nowIso = now.toISOString();

  const estRepo = createEstablishmentRepository(db);
  const userRepo = createUserRepository(db);
  const sessionRepo = createSessionRepository(db);
  const qrRepo = createQrRepository(db);
  const serviceRepo = createServiceRepository(db);

  const estA = estRepo.create({ publicId: 'est_a', name: 'Alderwood Clinic', category: 'CLINIC', timezone: 'Asia/Kolkata', now: nowIso });
  const estB = estRepo.create({ publicId: 'est_b', name: 'Northgate Lab', category: 'DIAGNOSTIC', timezone: 'Asia/Kolkata', now: nowIso });

  const deptA = Number(
    db.prepare('INSERT INTO departments (establishment_id, name, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(estA.id, 'General Medicine', 'Outpatient care', 1, nowIso, nowIso).lastInsertRowid,
  );
  const svcA = Number(
    db.prepare('INSERT INTO services (department_id, name, token_prefix, default_service_minutes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(deptA, 'Dr. Menon Consultation', 'OPD', 10, nowIso, nowIso).lastInsertRowid,
  );
  db.prepare("INSERT INTO service_counters (service_id, label, status, is_active, updated_at) VALUES (?, 'Room 1', 'ACTIVE', 1, ?)").run(svcA, nowIso);
  db.prepare('INSERT INTO queue_settings (establishment_id, service_id, updated_at) VALUES (?, NULL, ?)').run(estA.id, nowIso);

  const pwHash = await hashPassword('StrongPass!2026');
  userRepo.create({ publicId: 'usr_adm_a', establishmentId: estA.id, fullName: 'Admin A', email: 'admin@a.local', passwordHash: pwHash, role: 'ADMIN', now: nowIso });
  userRepo.create({ publicId: 'usr_adm_b', establishmentId: estB.id, fullName: 'Admin B', email: 'admin@b.local', passwordHash: pwHash, role: 'ADMIN', now: nowIso });
  userRepo.create({ publicId: 'usr_stf_a', establishmentId: estA.id, fullName: 'Staff A', email: 'staff@a.local', passwordHash: pwHash, role: 'STAFF', now: nowIso });

  const config = loadConfig({
    NODE_ENV: 'test',
    CLIENT_ORIGIN: 'http://localhost:5173',
    APP_PUBLIC_URL: 'https://queueless.example',
    LOG_LEVEL: 'silent',
    skipDotEnv: true,
  });

  const authService = createAuthService({ config, userRepo, sessionRepo, nowFn: () => now });
  const qrService = createQrService({ config, db, qrRepo, serviceRepo, nowFn: () => now });
  const app = createApp(config, { checkDb: () => true, authService, qrService });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function loginAs(email) {
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email, password: 'StrongPass!2026' }),
    });
    assert.equal(res.status, 200);
    return cookieFrom(res);
  }

  return {
    db,
    baseUrl,
    estA,
    estB,
    deptA,
    svcA,
    qrService,
    loginAs,
    advanceMs: (ms) => {
      now = new Date(now.getTime() + ms);
    },
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      closeDatabase(db);
    },
  };
}

test('Admin generates opaque REGISTRATION and ARRIVAL_VERIFICATION QR codes (SVG + data URL, zero PII)', async () => {
  const env = await setupQrTestEnv();
  try {
    const adminCookie = await env.loginAs('admin@a.local');
    const regRes = await fetch(`${env.baseUrl}/api/v1/admin/qr-codes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminCookie },
      body: JSON.stringify({ qr_type: 'REGISTRATION', label: 'Main Entrance Stand' }),
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    assert.match(regBody.data.qr_token, /^reg_/);
    assert.match(regBody.data.svg, /<svg[\s\S]*<\/svg>/);
    assert.match(regBody.data.data_url, /^data:image\/png;base64,/);
    assert.ok(regBody.data.qr_url.startsWith('https://queueless.example/register/reg_'));

    // Ensure QR URL carries NO email, password, session cookie, or sequential numeric ID
    assert.ok(!regBody.data.qr_url.includes('admin@a.local'));
    assert.ok(!regBody.data.qr_url.includes('ql_session'));
    assert.ok(!/\/register\/\d+$/.test(regBody.data.qr_url));

    const arrRes = await fetch(`${env.baseUrl}/api/v1/admin/qr-codes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminCookie },
      body: JSON.stringify({ qr_type: 'ARRIVAL_VERIFICATION', label: 'Check-In Desk' }),
    });
    assert.equal(arrRes.status, 201);
    const arrBody = await arrRes.json();
    assert.match(arrBody.data.qr_token, /^arr_/);
    assert.ok(arrBody.data.qr_url.startsWith('https://queueless.example/verify-arrival/arr_'));
  } finally {
    await env.close();
  }
});

test('Public QR validation returns services + wait ranges and rejects wrong QR type / invalid / expired / revoked', async () => {
  const env = await setupQrTestEnv();
  try {
    const adminCookie = await env.loginAs('admin@a.local');
    const createQr = async (payload) => {
      const res = await fetch(`${env.baseUrl}/api/v1/admin/qr-codes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminCookie },
        body: JSON.stringify(payload),
      });
      return (await res.json()).data;
    };

    const regQr = await createQr({ qr_type: 'REGISTRATION', label: 'Entrance' });
    const arrQr = await createQr({ qr_type: 'ARRIVAL_VERIFICATION', label: 'Desk' });
    const expQr = await createQr({
      qr_type: 'REGISTRATION',
      label: 'Temp Event Stand',
      expires_at: '2026-12-24T11:00:00.000Z',
    });

    // Valid registration QR
    const okRes = await fetch(`${env.baseUrl}/api/v1/public/qr/${regQr.qr_token}`);
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.data.establishment.name, 'Alderwood Clinic');
    assert.equal(okBody.data.departments[0].services[0].name, 'Dr. Menon Consultation');
    assert.match(okBody.data.departments[0].services[0].estimated_wait_range, /–/);

    // Wrong QR type (arrival QR used for registration)
    const wrongType = await fetch(`${env.baseUrl}/api/v1/public/qr/${arrQr.qr_token}`);
    assert.equal(wrongType.status, 400);
    assert.equal((await wrongType.json()).error.code, 'INVALID_QR_TYPE');

    // Unknown QR token
    const missing = await fetch(`${env.baseUrl}/api/v1/public/qr/reg_does_not_exist_123456`);
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error.code, 'QR_NOT_FOUND');

    // Expired QR
    env.advanceMs(2 * 60 * 60 * 1000);
    const expired = await fetch(`${env.baseUrl}/api/v1/public/qr/${expQr.qr_token}`);
    assert.equal(expired.status, 410);
    assert.equal((await expired.json()).error.code, 'QR_EXPIRED');

    // Rotate immediately revokes old token and activates new token
    const rotRes = await fetch(`${env.baseUrl}/api/v1/admin/qr-codes/${regQr.id}/rotate`, {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173', Cookie: adminCookie },
    });
    assert.equal(rotRes.status, 201);
    const rotated = (await rotRes.json()).data;
    assert.notEqual(rotated.qr_token, regQr.qr_token);

    const oldAfterRotate = await fetch(`${env.baseUrl}/api/v1/public/qr/${regQr.qr_token}`);
    assert.equal(oldAfterRotate.status, 410);
    assert.equal((await oldAfterRotate.json()).error.code, 'QR_REVOKED');

    const newAfterRotate = await fetch(`${env.baseUrl}/api/v1/public/qr/${rotated.qr_token}`);
    assert.equal(newAfterRotate.status, 200);
  } finally {
    await env.close();
  }
});

test('Admin QR endpoints enforce RBAC and single-establishment isolation', async () => {
  const env = await setupQrTestEnv();
  try {
    const staffCookie = await env.loginAs('staff@a.local');
    const adminACookie = await env.loginAs('admin@a.local');
    const adminBCookie = await env.loginAs('admin@b.local');

    // Staff cannot access Admin QR management
    const staffTry = await fetch(`${env.baseUrl}/api/v1/admin/qr-codes`, {
      headers: { Cookie: staffCookie },
    });
    assert.equal(staffTry.status, 403);

    // Admin A creates QR
    const createRes = await fetch(`${env.baseUrl}/api/v1/admin/qr-codes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminACookie },
      body: JSON.stringify({ qr_type: 'ARRIVAL_VERIFICATION', label: 'Desk A' }),
    });
    const qrA = (await createRes.json()).data;

    // Admin B cannot revoke or rotate Admin A's QR code
    const bRevoke = await fetch(`${env.baseUrl}/api/v1/admin/qr-codes/${qrA.id}/revoke`, {
      method: 'PATCH',
      headers: { Origin: 'http://localhost:5173', Cookie: adminBCookie },
    });
    assert.equal(bRevoke.status, 404);

    // Cross-establishment validator rejects Establishment A's QR for Establishment B
    assert.throws(
      () =>
        env.qrService.validateQrToken({
          rawToken: qrA.qr_url,
          expectedType: 'ARRIVAL_VERIFICATION',
          expectedEstablishmentId: env.estB.id,
        }),
      (err) => err.code === 'QR_ESTABLISHMENT_MISMATCH' && err.statusCode === 403,
    );
  } finally {
    await env.close();
  }
});
