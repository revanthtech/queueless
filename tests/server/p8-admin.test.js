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
import { createTokenRepository } from '../../server/src/repositories/tokenRepository.js';
import { createPredictionRepository } from '../../server/src/repositories/predictionRepository.js';
import { createStaffRepository } from '../../server/src/repositories/staffRepository.js';
import { createAdminRepository } from '../../server/src/repositories/adminRepository.js';
import { hashPassword } from '../../server/src/services/passwordService.js';
import { createAuthService } from '../../server/src/services/authService.js';
import { createQrService } from '../../server/src/services/qrService.js';
import { createQueueService } from '../../server/src/services/queueService.js';
import { createStaffQueueService } from '../../server/src/services/staffQueueService.js';
import { createAdminService } from '../../server/src/services/adminService.js';
import { createApp } from '../../server/src/app.js';

function cookieHeader(res, name = 'ql_session') {
  const m = (res.headers.get('set-cookie') || '').match(new RegExp(`${name}=([^;]+)`));
  return m ? `${name}=${m[1]}` : '';
}

async function setupAdminEnv() {
  const db = openDatabase(':memory:');
  runMigrations(db);
  const now = new Date('2026-12-24T10:00:00.000Z');
  const nowIso = now.toISOString();

  const estRepo = createEstablishmentRepository(db);
  const userRepo = createUserRepository(db);
  const sessionRepo = createSessionRepository(db);
  const qrRepo = createQrRepository(db);
  const serviceRepo = createServiceRepository(db);
  const tokenRepo = createTokenRepository(db);
  const predictionRepo = createPredictionRepository(db);
  const staffRepo = createStaffRepository(db);
  const adminRepo = createAdminRepository(db);

  const estA = estRepo.create({ publicId: 'est_a', name: 'Clinic A', category: 'CLINIC', timezone: 'UTC', now: nowIso });
  const estB = estRepo.create({ publicId: 'est_b', name: 'Clinic B', category: 'CLINIC', timezone: 'UTC', now: nowIso });

  const pwHash = await hashPassword('StrongPass!2026');
  const adminA = userRepo.create({ publicId: 'usr_adm_a', establishmentId: estA.id, fullName: 'Admin A', email: 'admin@a.local', passwordHash: pwHash, role: 'ADMIN', now: nowIso });
  userRepo.create({ publicId: 'usr_stf_a', establishmentId: estA.id, fullName: 'Staff A', email: 'staff@a.local', passwordHash: pwHash, role: 'STAFF', now: nowIso });
  userRepo.create({ publicId: 'usr_adm_b', establishmentId: estB.id, fullName: 'Admin B', email: 'admin@b.local', passwordHash: pwHash, role: 'ADMIN', now: nowIso });

  const config = loadConfig({
    NODE_ENV: 'test',
    CLIENT_ORIGIN: 'http://localhost:5173',
    APP_PUBLIC_URL: 'https://queueless.example',
    LOG_LEVEL: 'silent',
    skipDotEnv: true,
  });

  const authService = createAuthService({ config, userRepo, sessionRepo, nowFn: () => now });
  const qrService = createQrService({ config, db, qrRepo, serviceRepo, nowFn: () => now });
  const queueService = createQueueService({ db, qrService, serviceRepo, tokenRepo, predictionRepo, nowFn: () => now });
  const staffQueueService = createStaffQueueService({ db, staffRepo, serviceRepo, tokenRepo, predictionRepo, queueService, nowFn: () => now });
  const adminService = createAdminService({ adminRepo, serviceRepo, userRepo, sessionRepo, nowFn: () => now });

  const app = createApp(config, { checkDb: () => true, authService, qrService, queueService, staffQueueService, adminService });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function loginCookie(email, password = 'StrongPass!2026') {
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(res.status, 200);
    return cookieHeader(res);
  }

  return {
    db,
    baseUrl,
    adminA,
    loginCookie,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      closeDatabase(db);
    },
  };
}

test('Admin CRUD, settings validation, RBAC, and staff deactivation session revocation work cleanly', async () => {
  const env = await setupAdminEnv();
  try {
    const staffCookie = await env.loginCookie('staff@a.local');
    const adminCookie = await env.loginCookie('admin@a.local');

    // Staff denied on admin endpoints
    assert.equal((await fetch(`${env.baseUrl}/api/v1/admin/departments`, { headers: { Cookie: staffCookie } })).status, 403);

    // Empty analytics returns null rates cleanly (never NaN%)
    const emptyStats = await (await fetch(`${env.baseUrl}/api/v1/admin/analytics/summary`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(emptyStats.data.total_issued, 0);
    assert.equal(emptyStats.data.return_window_hit_rate_pct, null);
    assert.equal(emptyStats.data.absent_missed_rate_pct, null);

    // Create Department -> Service -> Counter
    const dept = (await (await fetch(`${env.baseUrl}/api/v1/admin/departments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminCookie },
      body: JSON.stringify({ name: 'Cardiology', description: 'Heart care' }),
    })).json()).data;
    assert.equal(dept.name, 'Cardiology');

    const svc = (await (await fetch(`${env.baseUrl}/api/v1/admin/departments/${dept.id}/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminCookie },
      body: JSON.stringify({ name: 'ECG Desk', token_prefix: 'ecg', default_service_minutes: 12 }),
    })).json()).data;
    assert.equal(svc.token_prefix, 'ECG');

    const cnt = (await (await fetch(`${env.baseUrl}/api/v1/admin/services/${svc.id}/counters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminCookie },
      body: JSON.stringify({ label: 'ECG Room 1' }),
    })).json()).data;
    assert.equal(cnt.label, 'ECG Room 1');

    // Update queue settings (invalid spread rejected, valid saved)
    const badSettings = await fetch(`${env.baseUrl}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminCookie },
      body: JSON.stringify({ min_window_spread_minutes: 40, max_window_spread_minutes: 20 }),
    });
    assert.equal(badSettings.status, 400);

    const goodSettings = await fetch(`${env.baseUrl}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminCookie },
      body: JSON.stringify({ min_window_spread_minutes: 10, max_window_spread_minutes: 25, max_missed_turns: 3 }),
    });
    assert.equal(goodSettings.status, 200);
    assert.equal((await goodSettings.json()).data.max_missed_turns, 3);

    // Admin cannot deactivate self
    const selfLock = await fetch(`${env.baseUrl}/api/v1/admin/staff/${env.adminA.public_id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminCookie },
      body: JSON.stringify({ is_active: false }),
    });
    assert.equal(selfLock.status, 409);

    // Create & deactivate new staff revokes active session immediately
    const newStaff = (await (await fetch(`${env.baseUrl}/api/v1/admin/staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminCookie },
      body: JSON.stringify({ full_name: 'Temp Nurse', email: 'temp@a.local', password: 'TempPassword!99', role: 'STAFF' }),
    })).json()).data;

    const tempCookie = await env.loginCookie('temp@a.local', 'TempPassword!99');
    assert.equal((await fetch(`${env.baseUrl}/api/v1/auth/me`, { headers: { Cookie: tempCookie } })).status, 200);

    const deactivate = await fetch(`${env.baseUrl}/api/v1/admin/staff/${newStaff.public_id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: adminCookie },
      body: JSON.stringify({ is_active: false }),
    });
    assert.equal(deactivate.status, 200);
    assert.equal((await fetch(`${env.baseUrl}/api/v1/auth/me`, { headers: { Cookie: tempCookie } })).status, 401);
  } finally {
    await env.close();
  }
});
