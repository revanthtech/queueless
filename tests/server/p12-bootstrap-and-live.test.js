import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { loadConfig } from '../../server/src/config/env.js';
import { openDatabase, closeDatabase } from '../../server/src/db/client.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { bootstrapProductionAdmin } from '../../server/src/db/bootstrapAdmin.js';
import { createUserRepository } from '../../server/src/repositories/userRepository.js';
import { createSessionRepository } from '../../server/src/repositories/sessionRepository.js';
import { createQrRepository } from '../../server/src/repositories/qrRepository.js';
import { createServiceRepository } from '../../server/src/repositories/serviceRepository.js';
import { createAdminRepository } from '../../server/src/repositories/adminRepository.js';
import { createStaffRepository } from '../../server/src/repositories/staffRepository.js';
import { createTokenRepository } from '../../server/src/repositories/tokenRepository.js';
import { createPredictionRepository } from '../../server/src/repositories/predictionRepository.js';
import { createAuthService } from '../../server/src/services/authService.js';
import { createQrService } from '../../server/src/services/qrService.js';
import { createQueueService } from '../../server/src/services/queueService.js';
import { createStaffQueueService } from '../../server/src/services/staffQueueService.js';
import { createAdminService } from '../../server/src/services/adminService.js';
import { createApp } from '../../server/src/app.js';

test('P12 Bootstrap: creates full initial venue + ADMIN atomically, refuses re-run, validates inputs & rolls back on error', async () => {
  const db = await openDatabase(':memory:');
  await runMigrations(db);
  try {
    // Rejects weak/placeholder passwords, invalid email, invalid timezone
    await assert.rejects(
      () =>
        bootstrapProductionAdmin(db, {
          establishmentName: 'Clinic',
          adminEmail: 'bad-email',
          adminPassword: 'VeryStrongPassword!99',
        }),
      /valid admin email/i,
    );
    await assert.rejects(
      () =>
        bootstrapProductionAdmin(db, {
          establishmentName: 'Clinic',
          adminEmail: 'admin@clinic.test',
          adminPassword: 'short',
        }),
      /10 and 128/i,
    );
    await assert.rejects(
      () =>
        bootstrapProductionAdmin(db, {
          establishmentName: 'Clinic',
          adminEmail: 'admin@clinic.test',
          adminPassword: 'CHANGE_ME_STRONG_PASS',
        }),
      /placeholder|weak/i,
    );
    await assert.rejects(
      () =>
        bootstrapProductionAdmin(db, {
          establishmentName: 'Clinic',
          timezone: 'Invalid/Zone',
          adminEmail: 'admin@clinic.test',
          adminPassword: 'VeryStrongPassword!99',
        }),
      /timezone/i,
    );

    // Atomic rollback if failure occurs mid-bootstrap
    await assert.rejects(
      () =>
        bootstrapProductionAdmin(db, {
          establishmentName: 'Rollback Clinic',
          adminEmail: 'admin@clinic.test',
          adminPassword: 'VeryStrongPassword!99',
          _afterInsertHook: async () => {
            throw new Error('simulated mid-bootstrap error');
          },
        }),
      /simulated mid-bootstrap error/,
    );
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM establishments')).c, 0);
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM users')).c, 0);
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM departments')).c, 0);

    // Real bootstrap succeeds & verifies records
    const result = await bootstrapProductionAdmin(db, {
      establishmentName: 'Apex Health Clinic',
      category: 'CLINIC',
      timezone: 'Asia/Kolkata',
      adminName: 'Dr. Rao',
      adminEmail: 'Admin@Apex.Local',
      adminPassword: 'StrongUniquePassword!2026',
      departmentName: 'Outpatient',
      serviceName: 'General Consult',
      tokenPrefix: 'opd',
      counterLabel: 'Desk 1',
      defaultServiceMinutes: 12,
    });
    assert.equal(result.establishment.name, 'Apex Health Clinic');
    assert.equal(result.service.token_prefix, 'OPD');
    assert.equal(result.counter.status, 'CLOSED');
    assert.equal(result.admin.email, 'admin@apex.local');
    assert.equal(result.admin.role, 'ADMIN');
    assert.equal(result.verification.adminCount, 1);
    assert.equal(result.verification.establishmentCount, 1);
    assert.ok(!JSON.stringify(result).includes('StrongUniquePassword!2026'));

    // Second run is strictly refused because an ADMIN already exists
    await assert.rejects(
      () =>
        bootstrapProductionAdmin(db, {
          establishmentName: 'Duplicate Clinic',
          adminEmail: 'second@apex.local',
          adminPassword: 'AnotherStrongPassword!2026',
        }),
      /already exists/i,
    );
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM establishments')).c, 1);
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM users')).c, 1);

    // Verify bootstrapped ADMIN can log in via production-mode HTTP cookie flow and run admin/staff endpoints
    const config = loadConfig({
      skipDotEnv: true,
      NODE_ENV: 'production',
      CLIENT_ORIGIN: 'https://queueless.example',
      APP_PUBLIC_URL: 'https://queueless.example',
      LOG_LEVEL: 'silent',
    });
    const authService = createAuthService({
      config,
      userRepo: createUserRepository(db),
      sessionRepo: createSessionRepository(db),
    });
    const qrService = createQrService({
      config,
      db,
      qrRepo: createQrRepository(db),
      serviceRepo: createServiceRepository(db),
    });
    const queueService = createQueueService({
      db,
      qrService,
      serviceRepo: createServiceRepository(db),
      tokenRepo: createTokenRepository(db),
      predictionRepo: createPredictionRepository(db),
    });
    const staffQueueService = createStaffQueueService({
      db,
      staffRepo: createStaffRepository(db),
      serviceRepo: createServiceRepository(db),
      tokenRepo: createTokenRepository(db),
      predictionRepo: createPredictionRepository(db),
      queueService,
    });
    const adminService = createAdminService({
      adminRepo: createAdminRepository(db),
      serviceRepo: createServiceRepository(db),
      userRepo: createUserRepository(db),
      sessionRepo: createSessionRepository(db),
    });
    const app = createApp(config, {
      checkDb: async () => true,
      authService,
      qrService,
      queueService,
      staffQueueService,
      adminService,
    });
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
      // Ensure NO public setup endpoint exists
      const setupProbe = await fetch(`${baseUrl}/api/v1/setup`, { method: 'POST' });
      assert.equal(setupProbe.status, 404);
      await setupProbe.text();

      const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://queueless.example' },
        body: JSON.stringify({ email: 'admin@apex.local', password: 'StrongUniquePassword!2026' }),
      });
      assert.equal(loginRes.status, 200);
      const setCookie = loginRes.headers.get('set-cookie') || '';
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /Secure/i);
      assert.match(setCookie, /SameSite=Lax/i);
      const cookie = setCookie.split(';')[0];
      await loginRes.json();

      // Admin accesses /admin/establishment and /staff/services
      const estRes = await fetch(`${baseUrl}/api/v1/admin/establishment`, { headers: { Cookie: cookie } });
      assert.equal(estRes.status, 200);
      assert.equal((await estRes.json()).data.name, 'Apex Health Clinic');

      const qrRes = await fetch(`${baseUrl}/api/v1/admin/qr-codes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://queueless.example', Cookie: cookie },
        body: JSON.stringify({ qr_type: 'REGISTRATION', label: 'Main Entrance' }),
      });
      assert.equal(qrRes.status, 201);
      await qrRes.json();

      const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
        method: 'POST',
        headers: { Origin: 'https://queueless.example', Cookie: cookie },
      });
      assert.equal(logoutRes.status, 200);
      await logoutRes.json();

      const afterLogout = await fetch(`${baseUrl}/api/v1/auth/me`, { headers: { Cookie: cookie } });
      assert.equal(afterLogout.status, 401);
      await afterLogout.text();
    } finally {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    closeDatabase(db);
  }
});
