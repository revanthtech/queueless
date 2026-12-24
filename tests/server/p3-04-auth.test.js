import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { loadConfig } from '../../server/src/config/env.js';
import { openDatabase, closeDatabase } from '../../server/src/db/client.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { createEstablishmentRepository } from '../../server/src/repositories/establishmentRepository.js';
import { createUserRepository } from '../../server/src/repositories/userRepository.js';
import { createSessionRepository } from '../../server/src/repositories/sessionRepository.js';
import { hashPassword, verifyPassword } from '../../server/src/services/passwordService.js';
import { createAuthService, hashSessionToken } from '../../server/src/services/authService.js';
import { requireAuth, requireRole, requireEstablishmentScope } from '../../server/src/middleware/auth.js';
import { createApp } from '../../server/src/app.js';

function extractCookieValue(setCookieHeader, cookieName) {
  if (!setCookieHeader) return null;
  const match = setCookieHeader.match(new RegExp(`${cookieName}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

async function setupAuthTestEnv(configOverrides = {}) {
  const db = openDatabase(':memory:');
  runMigrations(db);
  const now = new Date();
  const nowIso = now.toISOString();

  const estRepo = createEstablishmentRepository(db);
  const userRepo = createUserRepository(db);
  const sessionRepo = createSessionRepository(db);

  const estA = estRepo.create({ publicId: 'est_a', name: 'Clinic A', category: 'CLINIC', now: nowIso });
  const estB = estRepo.create({ publicId: 'est_b', name: 'Clinic B', category: 'CLINIC', now: nowIso });

  const adminHash = await hashPassword('AdminPass!2026');
  const staffHash = await hashPassword('StaffPass!2026');
  const inactiveHash = await hashPassword('Inactive!2026');

  const adminUser = userRepo.create({
    publicId: 'usr_admin_a',
    establishmentId: estA.id,
    fullName: 'Admin A',
    email: 'admin@a.local',
    passwordHash: adminHash,
    role: 'ADMIN',
    now: nowIso,
  });
  const staffUser = userRepo.create({
    publicId: 'usr_staff_a',
    establishmentId: estA.id,
    fullName: 'Staff A',
    email: 'staff@a.local',
    passwordHash: staffHash,
    role: 'STAFF',
    now: nowIso,
  });
  userRepo.create({
    publicId: 'usr_inactive',
    establishmentId: estA.id,
    fullName: 'Inactive Staff',
    email: 'inactive@a.local',
    passwordHash: inactiveHash,
    role: 'STAFF',
    isActive: 0,
    now: nowIso,
  });

  let currentTime = now;
  const config = loadConfig({
    NODE_ENV: 'test',
    CLIENT_ORIGIN: 'http://localhost:5173',
    SESSION_TTL_HOURS: '1',
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: '5',
    LOG_LEVEL: 'silent',
    skipDotEnv: true,
    ...configOverrides,
  });

  const authService = createAuthService({
    config,
    userRepo,
    sessionRepo,
    nowFn: () => currentTime,
  });

  const app = createApp(config, {
    checkDb: () => true,
    authService,
    registerTestRoutes: (appInstance) => {
      appInstance.get('/api/v1/test/admin-only', requireRole('ADMIN'), (_req, res) =>
        res.json({ data: { ok: true } }),
      );
      appInstance.get(
        '/api/v1/test/establishments/:id/data',
        requireAuth,
        requireEstablishmentScope((req) => req.params.id),
        (_req, res) => res.json({ data: { ok: true } }),
      );
    },
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  return {
    db,
    baseUrl,
    estA,
    estB,
    adminUser,
    staffUser,
    sessionRepo,
    advanceTimeMs: (ms) => {
      currentTime = new Date(currentTime.getTime() + ms);
    },
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      closeDatabase(db);
    },
  };
}

test('passwordService hashes with random salt and verifies timing-safely', async () => {
  const h1 = await hashPassword('StrongPass!99');
  const h2 = await hashPassword('StrongPass!99');
  assert.notEqual(h1, h2);
  assert.match(h1, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await verifyPassword('StrongPass!99', h1), true);
  assert.equal(await verifyPassword('WrongPass!99', h1), false);
  assert.equal(await verifyPassword('StrongPass!99', 'invalid-hash-format'), false);
});

test('Full cookie session lifecycle: login -> me -> hashed DB token -> logout -> 401', async () => {
  const env = await setupAuthTestEnv();
  try {
    const loginRes = await fetch(`${env.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:5173',
      },
      body: JSON.stringify({ email: 'ADMIN@A.LOCAL', password: 'AdminPass!2026' }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);

    const rawToken = extractCookieValue(setCookie, 'ql_session');
    assert.ok(rawToken && rawToken.length >= 32);

    // Ensure raw token is NOT stored in SQLite — only SHA-256 hash
    const rawLookup = env.db.prepare('SELECT token_hash FROM sessions WHERE token_hash = ?').get(rawToken);
    assert.equal(rawLookup, undefined);
    const expectedHash = hashSessionToken(rawToken);
    assert.ok(env.sessionRepo.findByTokenHash(expectedHash));

    const loginBody = await loginRes.json();
    assert.equal(loginBody.data.user.email, 'admin@a.local');
    assert.equal(loginBody.data.user.password_hash, undefined);
    assert.ok(!JSON.stringify(loginBody).includes(rawToken));

    // /me succeeds with cookie
    const meRes = await fetch(`${env.baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: `ql_session=${rawToken}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.data.user.role, 'ADMIN');
    assert.equal(meBody.data.user.password_hash, undefined);

    // Logout deletes session and clears cookie
    const logoutRes = await fetch(`${env.baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: 'http://localhost:5173',
        Cookie: `ql_session=${rawToken}`,
      },
    });
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers.get('set-cookie') || '', /Max-Age=0/i);
    assert.equal(env.sessionRepo.findByTokenHash(expectedHash), null);

    // Subsequent /me returns 401
    const afterLogout = await fetch(`${env.baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: `ql_session=${rawToken}` },
    });
    assert.equal(afterLogout.status, 401);
  } finally {
    await env.close();
  }
});

test('Session expiry revokes access and removes stale row', async () => {
  const env = await setupAuthTestEnv();
  try {
    const loginRes = await fetch(`${env.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: 'staff@a.local', password: 'StaffPass!2026' }),
    });
    const rawToken = extractCookieValue(loginRes.headers.get('set-cookie'), 'ql_session');
    const hash = crypto.createHash('sha256').update(rawToken).digest('hex');

    // Advance clock past 1-hour session TTL
    env.advanceTimeMs(61 * 60 * 1000);

    const meRes = await fetch(`${env.baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: `ql_session=${rawToken}` },
    });
    assert.equal(meRes.status, 401);
    assert.equal(env.sessionRepo.findByTokenHash(hash), null);
  } finally {
    await env.close();
  }
});

test('Invalid password, unknown email, and inactive user all return generic 401', async () => {
  const env = await setupAuthTestEnv();
  try {
    for (const creds of [
      { email: 'admin@a.local', password: 'wrong-password' },
      { email: 'nobody@a.local', password: 'AdminPass!2026' },
      { email: 'inactive@a.local', password: 'Inactive!2026' },
    ]) {
      const res = await fetch(`${env.baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
        body: JSON.stringify(creds),
      });
      assert.equal(res.status, 401);
      const body = await res.json();
      assert.equal(body.error.code, 'INVALID_CREDENTIALS');
      assert.equal(body.error.message, 'Invalid email or password.');
    }
  } finally {
    await env.close();
  }
});

test('Login rate limiter returns 429 with Retry-After after max attempts', async () => {
  const env = await setupAuthTestEnv({ LOGIN_RATE_LIMIT_MAX_ATTEMPTS: '3' });
  try {
    for (let i = 0; i < 3; i += 1) {
      const res = await fetch(`${env.baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
        body: JSON.stringify({ email: 'admin@a.local', password: 'wrong' }),
      });
      assert.equal(res.status, 401);
    }
    const blocked = await fetch(`${env.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: 'admin@a.local', password: 'wrong' }),
    });
    assert.equal(blocked.status, 429);
    assert.ok(blocked.headers.get('retry-after'));
    const body = await blocked.json();
    assert.equal(body.error.code, 'RATE_LIMITED');
  } finally {
    await env.close();
  }
});

test('RBAC and single-establishment scoping enforce 401 and 403 properly', async () => {
  const env = await setupAuthTestEnv();
  try {
    // Unauthenticated
    const unauth = await fetch(`${env.baseUrl}/api/v1/test/admin-only`);
    assert.equal(unauth.status, 401);

    // Login as Staff A
    const staffLogin = await fetch(`${env.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: 'staff@a.local', password: 'StaffPass!2026' }),
    });
    const staffToken = extractCookieValue(staffLogin.headers.get('set-cookie'), 'ql_session');

    // Staff denied on admin-only endpoint
    const staffOnAdmin = await fetch(`${env.baseUrl}/api/v1/test/admin-only`, {
      headers: { Cookie: `ql_session=${staffToken}` },
    });
    assert.equal(staffOnAdmin.status, 403);

    // Staff allowed on Establishment A, denied on Establishment B
    const ownScope = await fetch(`${env.baseUrl}/api/v1/test/establishments/${env.estA.id}/data`, {
      headers: { Cookie: `ql_session=${staffToken}` },
    });
    assert.equal(ownScope.status, 200);

    const otherScope = await fetch(`${env.baseUrl}/api/v1/test/establishments/${env.estB.id}/data`, {
      headers: { Cookie: `ql_session=${staffToken}` },
    });
    assert.equal(otherScope.status, 403);
    const body = await otherScope.json();
    assert.equal(body.error.code, 'ESTABLISHMENT_SCOPE_DENIED');

    // Admin A allowed on admin-only
    const adminLogin = await fetch(`${env.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: 'admin@a.local', password: 'AdminPass!2026' }),
    });
    const adminToken = extractCookieValue(adminLogin.headers.get('set-cookie'), 'ql_session');
    const adminOk = await fetch(`${env.baseUrl}/api/v1/test/admin-only`, {
      headers: { Cookie: `ql_session=${adminToken}` },
    });
    assert.equal(adminOk.status, 200);
  } finally {
    await env.close();
  }
});

test('Production login sets Secure flag on session cookie', async () => {
  const env = await setupAuthTestEnv({
    NODE_ENV: 'production',
    CLIENT_ORIGIN: 'https://app.queueless.example',
  });
  try {
    const res = await fetch(`${env.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://app.queueless.example' },
      body: JSON.stringify({ email: 'admin@a.local', password: 'AdminPass!2026' }),
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('set-cookie') || '', /;\s*Secure/i);
  } finally {
    await env.close();
  }
});
