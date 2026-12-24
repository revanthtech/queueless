import { createServer } from '../../client/node_modules/vite/dist/node/index.js';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import React from '../../client/node_modules/react/index.js';
import { renderToString } from '../../client/node_modules/react-dom/server.node.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../../client');
const rrdEsm = path.resolve(rootDir, 'node_modules/react-router-dom/dist/index.mjs');

const server = await createServer({
  root: rootDir,
  server: { middlewareMode: true },
  appType: 'custom',
  resolve: { alias: { 'react-router-dom': rrdEsm } },
  ssr: { noExternal: ['react-router-dom', 'react-router', 'lucide-react'] },
});

try {
  const { AppRoutes } = await server.ssrLoadModule('/src/routes/AppRoutes.jsx');
  const { AuthProvider } = await server.ssrLoadModule('/src/hooks/useAuth.jsx');
  const { StaticRouter } = await server.ssrLoadModule('react-router-dom');
  const { extractQrToken } = await server.ssrLoadModule('/src/utils/qrInput.js');

  assert.equal(extractQrToken('reg_abc1234567'), 'reg_abc1234567');
  assert.equal(extractQrToken('https://queueless.example/register/reg_xyz1234567'), 'reg_xyz1234567');
  assert.equal(extractQrToken('https://queueless.example/verify-arrival/arr_xyz1234567'), 'arr_xyz1234567');
  console.log('PASS: extractQrToken helper assertions');

  const routes = [
    '/',
    '/how-it-works',
    '/login',
    '/register',
    '/register/reg_sample_token_1234',
    '/verify-arrival/arr_sample_token_1234',
    '/customer',
    '/customer/track',
    '/customer/track/trk_sample_token_1234567890',
    '/customer/token',
    '/customer/token/trk_sample_token_1234567890',
    '/staff',
    '/staff/queue',
    '/admin',
    '/admin/establishments',
    '/admin/qr-codes',
    '/admin/settings',
    '/missing-page',
  ];

  const rendered = {};
  for (const r of routes) {
    const html = renderToString(
      React.createElement(
        StaticRouter,
        { location: r },
        React.createElement(AuthProvider, null, React.createElement(AppRoutes)),
      ),
    );
    rendered[r] = html;
    console.log(`PASS: ${r} rendered (${html.length} chars)`);
  }

  assert.ok(rendered['/login'].includes('Sign in'), 'Login page missing sign in heading/control');
  assert.ok(rendered['/register'].includes('Scan Entrance Registration QR'));
  assert.ok(rendered['/register'].includes('Enter code manually'));
  assert.ok(rendered['/verify-arrival/arr_sample_token_1234'].includes('Confirm your arrival'));
  assert.ok(rendered['/customer'].includes('Scan Entrance QR'), '/customer missing Scan Entrance QR CTA');
  assert.ok(rendered['/customer/track'].includes('Track live token'), '/customer/track missing live lookup');
  assert.ok(rendered['/customer/token'].includes('Scan Entrance QR'), '/customer/token missing Scan Entrance QR CTA');
  assert.ok(rendered['/staff'].includes('Staff sign-in required'), '/staff missing sign-in prompt');
  assert.ok(rendered['/staff/queue'].includes('Staff sign-in required'), '/staff/queue missing sign-in prompt');
  assert.ok(rendered['/admin'].includes('Admin sign-in required'), '/admin missing sign-in prompt');
  assert.ok(rendered['/admin/establishments'].includes('Admin sign-in required'), '/admin/establishments missing sign-in prompt');
  assert.ok(rendered['/admin/qr-codes'].includes('QR'));
  assert.ok(rendered['/admin/settings'].includes('Settings'));

  for (const [route, html] of Object.entries(rendered)) {
    assert.ok(!html.includes('Demo preview data'), `${route} still renders Demo preview data banner`);
    assert.ok(!html.includes('Backend APIs and live Socket.IO updates are not connected'), `${route} still renders stale Phase 2 notice`);
    assert.ok(!html.includes('Live updates connect in Phase 5'), `${route} still renders stale Phase 5 notice`);
  }

  for (const customerRoute of ['/customer', '/customer/track', '/customer/token', '/customer/token/trk_sample_token_1234567890']) {
    const html = rendered[customerRoute];
    assert.ok(!html.includes('href="/staff'), `${customerRoute} leaked /staff link`);
    assert.ok(!html.includes('href="/admin'), `${customerRoute} leaked /admin link`);
  }
  for (const staffRoute of ['/staff', '/staff/queue']) {
    const html = rendered[staffRoute];
    assert.ok(!html.includes('href="/customer'), `${staffRoute} leaked /customer link`);
    assert.ok(!html.includes('href="/admin/qr-codes"'), `${staffRoute} leaked /admin/qr-codes link`);
    assert.ok(!html.includes('href="/admin/settings"'), `${staffRoute} leaked /admin/settings link`);
    assert.ok(!html.includes('href="/admin/establishments"'), `${staffRoute} leaked /admin/establishments link`);
  }
  for (const adminRoute of ['/admin', '/admin/establishments', '/admin/qr-codes', '/admin/settings']) {
    const html = rendered[adminRoute];
    assert.ok(html.includes('href="/admin/qr-codes"'), `${adminRoute} missing /admin/qr-codes link`);
    assert.ok(html.includes('href="/admin/settings"'), `${adminRoute} missing /admin/settings link`);
    assert.ok(!html.includes('href="/customer'), `${adminRoute} leaked /customer link`);
    assert.ok(!html.includes('href="/staff'), `${adminRoute} leaked /staff link`);
  }

  console.log('PASS: SSR route & role navigation isolation checks (18 routes)');
} finally {
  await server.close();
}
