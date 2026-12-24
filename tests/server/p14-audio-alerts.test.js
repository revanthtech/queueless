import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import {
  CHIME_FREQUENCIES,
  CHIME_TIMING,
  CALL_VIBRATION_PATTERN,
  TEST_VIBRATION_PATTERN,
  buildCallEventKey,
  createCallAlertDeduper,
  createTurnAudioController,
  readAlertsPreference,
  writeAlertsPreference,
  scheduleTwoToneChimeSequence,
  triggerVibration,
} from '../../client/src/utils/turnAlerts.js';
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
import { createSocketServer } from '../../server/src/realtime/socketServer.js';
import { createApp } from '../../server/src/app.js';

const require = createRequire(import.meta.url);
const { io: createClient } = require('../../client/node_modules/socket.io-client/build/cjs/index.js');

function createMockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function createFakeAudioParam() {
  const events = [];
  return {
    events,
    setValueAtTime(value, time) {
      events.push({ op: 'set', value, time });
    },
    linearRampToValueAtTime(value, time) {
      events.push({ op: 'linear', value, time });
    },
    exponentialRampToValueAtTime(value, time) {
      events.push({ op: 'exp', value, time });
    },
  };
}

function createFakeAudioContextClass({ initialState = 'suspended', resumeBehavior = 'resolve', tracker = {} } = {}) {
  tracker.instances = tracker.instances || [];
  return class FakeAudioContext {
    constructor() {
      this.state = initialState;
      this.currentTime = 1.0;
      this.destination = { kind: 'destination' };
      this.oscillators = [];
      this.gains = [];
      this.compressors = [];
      this.listeners = new Map();
      this.resumeCalls = 0;
      this.closeCalls = 0;
      tracker.instances.push(this);
    }

    addEventListener(name, fn) {
      if (!this.listeners.has(name)) this.listeners.set(name, new Set());
      this.listeners.get(name).add(fn);
    }

    removeEventListener(name, fn) {
      this.listeners.get(name)?.delete(fn);
    }

    emitState(nextState) {
      this.state = nextState;
      for (const fn of this.listeners.get('statechange') || []) fn();
    }

    async resume() {
      this.resumeCalls += 1;
      if (resumeBehavior === 'reject') {
        throw new Error('NotAllowedError: play blocked');
      }
      if (resumeBehavior === 'stay-suspended') {
        return;
      }
      this.emitState('running');
    }

    async close() {
      this.closeCalls += 1;
      this.emitState('closed');
    }

    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: createFakeAudioParam(),
        connectedTo: null,
        startedAt: null,
        stoppedAt: null,
        connect(dest) {
          this.connectedTo = dest;
        },
        start(t) {
          this.startedAt = t;
        },
        stop(t) {
          this.stoppedAt = t;
        },
      };
      this.oscillators.push(osc);
      return osc;
    }

    createGain() {
      const gain = {
        gain: createFakeAudioParam(),
        connectedTo: null,
        connect(dest) {
          this.connectedTo = dest;
        },
      };
      this.gains.push(gain);
      return gain;
    }

    createDynamicsCompressor() {
      const comp = {
        threshold: createFakeAudioParam(),
        knee: createFakeAudioParam(),
        ratio: createFakeAudioParam(),
        attack: createFakeAudioParam(),
        release: createFakeAudioParam(),
        connectedTo: null,
        connect(dest) {
          this.connectedTo = dest;
        },
      };
      this.compressors.push(comp);
      return comp;
    }
  };
}

test('scheduleTwoToneChimeSequence schedules 3 pleasant two-tone chimes with louder peak gain and short gaps', () => {
  const tracker = {};
  const FakeCtx = createFakeAudioContextClass({ initialState: 'running', tracker });
  const ctx = new FakeCtx();

  const durationMs = scheduleTwoToneChimeSequence(ctx, { repeatCount: 3 });

  // 3 repeats x 2 tones x (fundamental + soft harmonic) = 12 oscillators
  assert.equal(ctx.oscillators.length, 12);
  assert.equal(ctx.compressors.length, 1);

  const sineFreqs = ctx.oscillators
    .filter((o) => o.type === 'sine')
    .map((o) => o.frequency.events[0].value);
  assert.deepEqual(sineFreqs, [
    CHIME_FREQUENCIES.firstFundamental,
    CHIME_FREQUENCIES.secondFundamental,
    CHIME_FREQUENCIES.firstFundamental,
    CHIME_FREQUENCIES.secondFundamental,
    CHIME_FREQUENCIES.firstFundamental,
    CHIME_FREQUENCIES.secondFundamental,
  ]);

  const harmonicFreqs = ctx.oscillators
    .filter((o) => o.type === 'triangle')
    .map((o) => o.frequency.events[0].value);
  assert.deepEqual(harmonicFreqs, [
    CHIME_FREQUENCIES.firstHarmonic,
    CHIME_FREQUENCIES.secondHarmonic,
    CHIME_FREQUENCIES.firstHarmonic,
    CHIME_FREQUENCIES.secondHarmonic,
    CHIME_FREQUENCIES.firstHarmonic,
    CHIME_FREQUENCIES.secondHarmonic,
  ]);

  // Verify louder peak gain (0.55) vs old 0.08 beep
  const maxPeak = Math.max(
    ...ctx.gains.flatMap((g) => g.gain.events.filter((e) => e.op === 'linear').map((e) => e.value)),
  );
  assert.equal(maxPeak, CHIME_TIMING.peakGain);
  assert.ok(maxPeak >= 0.5 && maxPeak <= 0.7);

  // Verify 3 distinct start times separated by tone1 + toneGap + tone2 + repeatGap
  const chimeStarts = ctx.oscillators
    .filter((o, i) => o.type === 'sine' && i % 4 === 0)
    .map((o) => o.startedAt);
  assert.equal(chimeStarts.length, 3);
  const expectedStride =
    CHIME_TIMING.tone1Duration + CHIME_TIMING.toneGap + CHIME_TIMING.tone2Duration + CHIME_TIMING.repeatGap;
  assert.ok(Math.abs(chimeStarts[1] - chimeStarts[0] - expectedStride) < 0.001);
  assert.ok(Math.abs(chimeStarts[2] - chimeStarts[1] - expectedStride) < 0.001);
  assert.ok(durationMs >= 2400 && durationMs <= 3000);
});

test('createTurnAudioController reuses & resumes AudioContext, plays 1x on testSound and 3x on playCallAlert', async () => {
  const tracker = {};
  const FakeCtx = createFakeAudioContextClass({ initialState: 'suspended', tracker });
  const stateUpdates = [];
  const vibratedPatterns = [];
  const timers = [];

  const controller = createTurnAudioController({
    getAudioContextCtor: () => FakeCtx,
    nav: {
      vibrate: (p) => {
        vibratedPatterns.push(p);
        return true;
      },
    },
    onStateChange: (s) => stateUpdates.push(s),
    setTimer: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimer: () => {},
  });

  // Enable resumes suspended context inside user gesture & plays 1x chime without closing context
  const enableRes = await controller.enable({ playConfirmation: true });
  assert.equal(enableRes.ok, true);
  assert.equal(enableRes.state, 'enabled');
  assert.equal(tracker.instances.length, 1);
  const ctx = tracker.instances[0];
  assert.equal(ctx.resumeCalls, 1);
  assert.equal(ctx.closeCalls, 0);
  assert.equal(ctx.oscillators.length, 4); // 1x two-tone chime

  // Test sound works independently and reuses the EXACT same AudioContext
  const testRes = await controller.testSound();
  assert.equal(testRes.ok, true);
  assert.equal(tracker.instances.length, 1);
  assert.equal(ctx.oscillators.length, 8); // +4 oscillators
  assert.deepEqual(vibratedPatterns[1], TEST_VIBRATION_PATTERN);

  // Browser suspends context in background -> state listener reports 'blocked' honestly
  ctx.emitState('suspended');
  assert.equal(controller.getState().state, 'blocked');

  // Incoming TURN_CALLED resumes suspended context, plays 3x chime, vibrates 3-pulse pattern
  timers.pop()?.(); // simulate previous test sound finished
  const callRes = await controller.playCallAlert();
  assert.equal(callRes.ok, true);
  assert.equal(callRes.skipped, false);
  assert.equal(ctx.resumeCalls, 2);
  assert.equal(ctx.oscillators.length, 20); // +12 oscillators (3x two-tone)
  assert.deepEqual(vibratedPatterns[2], CALL_VIBRATION_PATTERN);

  // Immediate duplicate trigger while playing is skipped (no overlapping sound)
  const overlapRes = await controller.playCallAlert();
  assert.equal(overlapRes.skipped, true);
  assert.equal(ctx.oscillators.length, 20);

  // Cleanup disposes context properly
  controller.dispose();
  assert.equal(ctx.closeCalls, 1);
  assert.equal(controller.getState().contextState, 'none');
});

test('createTurnAudioController reports blocked and unsupported states honestly', async () => {
  const unsupportedCtrl = createTurnAudioController({ getAudioContextCtor: () => null });
  const unsup = await unsupportedCtrl.testSound();
  assert.equal(unsup.ok, false);
  assert.equal(unsup.state, 'unsupported');
  assert.match(unsup.error, /not supported/i);

  const BlockedCtx = createFakeAudioContextClass({ initialState: 'suspended', resumeBehavior: 'reject' });
  const blockedCtrl = createTurnAudioController({ getAudioContextCtor: () => BlockedCtx });
  const blk = await blockedCtrl.enable({ playConfirmation: true });
  assert.equal(blk.ok, false);
  assert.equal(blk.state, 'blocked');
  assert.match(blk.error, /blocked|NotAllowedError/i);

  const StuckCtx = createFakeAudioContextClass({ initialState: 'suspended', resumeBehavior: 'stay-suspended' });
  const stuckCtrl = createTurnAudioController({ getAudioContextCtor: () => StuckCtx });
  const stk = await stuckCtrl.testSound();
  assert.equal(stk.ok, false);
  assert.equal(stk.state, 'blocked');

  // Vibration helper safely no-ops when missing or throwing
  assert.equal(triggerVibration(CALL_VIBRATION_PATTERN, {}), false);
  assert.equal(
    triggerVibration(CALL_VIBRATION_PATTERN, {
      vibrate: () => {
        throw new Error('denied');
      },
    }),
    false,
  );
});

test('Call alert deduplication & acknowledgment persist across reconnects and page refreshes', () => {
  const storage = createMockStorage();
  const deduper1 = createCallAlertDeduper(storage);

  // Same key produced by token:updated.called_at and TURN_CALLED notification.created_at
  const keyFromToken = buildCallEventKey({ tokenCode: 'GEN-007', calledAt: '2026-12-24T12:00:00.000Z' });
  const keyFromNotif = buildCallEventKey({ tokenCode: 'GEN-007', calledAt: '2026-12-24T12:00:00.000Z' });
  assert.equal(keyFromToken, keyFromNotif);

  // First event alerts; immediate duplicate notification is suppressed
  assert.equal(deduper1.shouldAlert(keyFromToken), true);
  assert.equal(deduper1.shouldAlert(keyFromNotif), false);

  // Acknowledge banner persists across simulated page refresh (new deduper instance on same storage)
  deduper1.acknowledge(keyFromToken);
  const deduperAfterRefresh = createCallAlertDeduper(storage);
  assert.equal(deduperAfterRefresh.shouldAlert(keyFromToken), false);
  assert.equal(deduperAfterRefresh.isAcknowledged(keyFromToken), true);

  // Brand-new recall (different called_at) triggers alert again and resets ack banner
  const recallKey = buildCallEventKey({ tokenCode: 'GEN-007', calledAt: '2026-12-24T12:12:00.000Z' });
  assert.equal(deduperAfterRefresh.isAcknowledged(recallKey), false);
  assert.equal(deduperAfterRefresh.shouldAlert(recallKey), true);

  // Alert opt-in preference persists cleanly
  assert.equal(readAlertsPreference(storage), false);
  writeAlertsPreference(true, storage);
  assert.equal(readAlertsPreference(storage), true);
  writeAlertsPreference(false, storage);
  assert.equal(readAlertsPreference(storage), false);
});

test('Socket.IO token:updated and TURN_CALLED notification share identical dedupe key on live staff call', async () => {
  const db = await openDatabase(':memory:');
  await runMigrations(db);
  const now = new Date('2026-12-24T12:00:00.000Z');
  const nowIso = now.toISOString();

  const estRepo = createEstablishmentRepository(db);
  const userRepo = createUserRepository(db);
  const sessionRepo = createSessionRepository(db);
  const qrRepo = createQrRepository(db);
  const serviceRepo = createServiceRepository(db);
  const tokenRepo = createTokenRepository(db);
  const predictionRepo = createPredictionRepository(db);
  const staffRepo = createStaffRepository(db);

  const est = await estRepo.create({ publicId: 'est_aud', name: 'Harmony Clinic', category: 'CLINIC', timezone: 'UTC', now: nowIso });
  const deptId = (await db.run('INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [est.id, 'OPD', nowIso, nowIso])).lastInsertRowid;
  const svcId = (await db.run('INSERT INTO services (department_id, name, token_prefix, default_service_minutes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [deptId, 'Care', 'CR', 10, nowIso, nowIso])).lastInsertRowid;
  const cntId = (await db.run("INSERT INTO service_counters (service_id, label, status, is_active, updated_at) VALUES (?, 'Room 2', 'ACTIVE', 1, ?)", [svcId, nowIso])).lastInsertRowid;
  const regQr = await qrRepo.create({ establishmentId: est.id, qrToken: 'reg_audio_00001', qrType: 'REGISTRATION', label: 'Desk', now: nowIso });
  await userRepo.create({ publicId: 'usr_aud_stf', establishmentId: est.id, fullName: 'Staff', email: 's@audio.local', passwordHash: await hashPassword('StrongPass!2026'), role: 'STAFF', now: nowIso });

  const config = loadConfig({ NODE_ENV: 'test', CLIENT_ORIGIN: 'http://localhost:5173', APP_PUBLIC_URL: 'https://queueless.example', LOG_LEVEL: 'silent', skipDotEnv: true });
  const authService = createAuthService({ config, userRepo, sessionRepo, nowFn: () => now });
  const qrService = createQrService({ config, db, qrRepo, serviceRepo, nowFn: () => now });
  let emitter = null;
  const proxy = { emitTokenMutation: (p) => emitter?.emitTokenMutation(p) };
  const queueService = createQueueService({ db, qrService, serviceRepo, tokenRepo, predictionRepo, realtimeEmitter: proxy, nowFn: () => now });
  const staffQueueService = createStaffQueueService({ db, staffRepo, serviceRepo, tokenRepo, predictionRepo, queueService, realtimeEmitter: proxy, nowFn: () => now });

  const app = createApp(config, { checkDb: async () => true, authService, qrService, queueService, staffQueueService });
  const server = http.createServer(app);
  const realtime = createSocketServer({ httpServer: server, config, authService, serviceRepo, tokenRepo, getCustomerTokenDto: (r) => queueService.buildCustomerTokenDto(r) });
  emitter = realtime.emitter;

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  let sock = null;

  try {
    const reg = await queueService.registerToken({ qrToken: regQr.qr_token, serviceId: svcId });
    const row = await db.get('SELECT public_id FROM queue_tokens WHERE tracking_token = ?', [reg.token.tracking_token]);

    sock = createClient(baseUrl, { transports: ['websocket'], forceNew: true });
    await new Promise((r) => sock.once('connect', r));
    await new Promise((r) => sock.emit('join:token', { tracking_token: reg.token.tracking_token }, r));

    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: 's@audio.local', password: 'StrongPass!2026' }),
    });
    const cookieMatch = (loginRes.headers.get('set-cookie') || '').match(/ql_session=([^;]+)/);
    const cookie = `ql_session=${cookieMatch[1]}`;

    await fetch(`${baseUrl}/api/v1/staff/tokens/${row.public_id}/verify-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookie },
      body: JSON.stringify({ reason: 'Present' }),
    });

    const tokenUpdatedP = new Promise((resolve) => {
      sock.on('token:updated', (p) => {
        if (p.status === 'CALLED') resolve(p);
      });
    });
    const notifCreatedP = new Promise((resolve) => {
      sock.on('notification:created', (p) => {
        if (p.notification_type === 'TURN_CALLED') resolve(p);
      });
    });

    const callRes = await fetch(`${baseUrl}/api/v1/staff/services/${svcId}/call-next`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookie },
      body: JSON.stringify({ counter_id: cntId }),
    });
    assert.equal(callRes.status, 200);

    const [updated, notif] = await Promise.all([tokenUpdatedP, notifCreatedP]);
    assert.equal(updated.called_at, notif.created_at);

    // Simulate client receiving BOTH events back-to-back -> audio fires EXACTLY once (3x chime)
    const deduper = createCallAlertDeduper(createMockStorage());
    const FakeCtx = createFakeAudioContextClass({ initialState: 'running' });
    const audio = createTurnAudioController({ getAudioContextCtor: () => FakeCtx });
    await audio.enable({ playConfirmation: false });

    let playCalls = 0;
    const handle = async (key) => {
      if (deduper.shouldAlert(key)) {
        playCalls += 1;
        await audio.playCallAlert();
      }
    };
    await handle(buildCallEventKey({ tokenCode: updated.token_code, calledAt: updated.called_at }));
    await handle(buildCallEventKey({ tokenCode: updated.token_code, calledAt: notif.created_at }));
    assert.equal(playCalls, 1);
    audio.dispose();
  } finally {
    sock?.disconnect();
    server.closeAllConnections?.();
    await realtime.close();
    await new Promise((r) => server.close(r));
    closeDatabase(db);
  }
});
