import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { loadConfig } from '../../server/src/config/env.js';
import { createApp } from '../../server/src/app.js';

async function startTestServer(configOverrides = {}, appOptions = {}) {
  const config = loadConfig({
    NODE_ENV: 'test',
    CLIENT_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
    skipDotEnv: true,
    ...configOverrides,
  });
  const app = createApp(config, appOptions);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('GET /api/v1/health returns ok envelope and security headers', async () => {
  const srv = await startTestServer({}, { checkDb: () => true });
  try {
    const res = await fetch(`${srv.baseUrl}/api/v1/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.match(res.headers.get('permissions-policy') || '', /camera=\(self\)/);

    const body = await res.json();
    assert.equal(body.data.status, 'ok');
    assert.equal(body.data.database, 'connected');
    assert.ok(body.data.timestamp);
  } finally {
    await srv.close();
  }
});

test('GET /api/v1/health returns 503 when DB check fails', async () => {
  const srv = await startTestServer(
    {},
    {
      checkDb: () => {
        throw new Error('db down');
      },
    },
  );
  try {
    const res = await fetch(`${srv.baseUrl}/api/v1/health`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.data.status, 'degraded');
    assert.equal(body.data.database, 'unavailable');
  } finally {
    await srv.close();
  }
});

test('Unknown route returns standardized 404 envelope', async () => {
  const srv = await startTestServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/v1/does-not-exist`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error.code, 'NOT_FOUND');
    assert.ok(body.error.message);
  } finally {
    await srv.close();
  }
});

test('Strict CORS allows configured origin and blocks disallowed preflight origin', async () => {
  const srv = await startTestServer();
  try {
    const allowed = await fetch(`${srv.baseUrl}/api/v1/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');

    const blocked = await fetch(`${srv.baseUrl}/api/v1/health`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://evil.example',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(blocked.status, 403);
    const body = await blocked.json();
    assert.equal(body.error.code, 'CORS_ORIGIN_DENIED');
  } finally {
    await srv.close();
  }
});

test('CSRF origin check blocks mismatched origin on state-changing requests', async () => {
  const srv = await startTestServer(
    { NODE_ENV: 'production', CLIENT_ORIGIN: 'https://app.queueless.example' },
    {
      registerTestRoutes: (app) => {
        app.post('/api/v1/test-mutation', (_req, res) => res.json({ ok: true }));
      },
    },
  );
  try {
    const bad = await fetch(`${srv.baseUrl}/api/v1/test-mutation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://attacker.example',
      },
      body: JSON.stringify({}),
    });
    assert.equal(bad.status, 403);
    const body = await bad.json();
    assert.equal(body.error.code, 'CSRF_ORIGIN_MISMATCH');

    const missingOriginWithCookie = await fetch(`${srv.baseUrl}/api/v1/test-mutation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: 'ql_session=abc123',
      },
      body: JSON.stringify({}),
    });
    assert.equal(missingOriginWithCookie.status, 403);
    const body2 = await missingOriginWithCookie.json();
    assert.equal(body2.error.code, 'CSRF_ORIGIN_REQUIRED');
  } finally {
    await srv.close();
  }
});

test('Malformed JSON returns 400 and unexpected error hides stack traces', async () => {
  const srv = await startTestServer(
    { NODE_ENV: 'production', CLIENT_ORIGIN: 'https://app.queueless.example' },
    {
      registerTestRoutes: (app) => {
        app.get('/api/v1/boom', () => {
          throw new Error('sensitive internal secret detail');
        });
      },
    },
  );
  try {
    const badJson = await fetch(`${srv.baseUrl}/api/v1/health`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://app.queueless.example',
      },
      body: '{invalid json',
    });
    assert.equal(badJson.status, 400);
    const j = await badJson.json();
    assert.equal(j.error.code, 'INVALID_JSON');

    const boom = await fetch(`${srv.baseUrl}/api/v1/boom`);
    assert.equal(boom.status, 500);
    const b = await boom.json();
    assert.equal(b.error.code, 'INTERNAL_ERROR');
    assert.ok(!JSON.stringify(b).includes('sensitive internal secret detail'));
    assert.ok(!JSON.stringify(b).includes('stack'));
  } finally {
    await srv.close();
  }
});

test('loadConfig fails fast when production CLIENT_ORIGIN is missing', () => {
  assert.throws(
    () => loadConfig({ NODE_ENV: 'production', CLIENT_ORIGIN: '', skipDotEnv: true }),
    /CLIENT_ORIGIN/,
  );
});
