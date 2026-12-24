/**
 * Customer Turn Audio, Vibration & Call Deduplication Helpers.
 *
 * Design goals:
 * - Warm, pleasant, clearly audible two-tone chime (E5 -> A5 with soft 2nd harmonic)
 *   suitable for hospitals, clinics, salons, and service centres.
 * - Never attempts to bypass OS/device volume controls or browser autoplay policies.
 * - Single reusable AudioContext per page lifecycle (never closed between chimes).
 * - Deduplicates TURN_CALLED alerts across token:updated, notification:created,
 *   Socket.IO reconnects, and page refreshes via sessionStorage-backed keys.
 */

export const CHIME_FREQUENCIES = Object.freeze({
  firstFundamental: 659.25, // E5
  firstHarmonic: 1318.5, // E6 (subtle warmth)
  secondFundamental: 880.0, // A5
  secondHarmonic: 1760.0, // A6 (subtle clarity)
});

export const CHIME_TIMING = Object.freeze({
  tone1Duration: 0.24,
  toneGap: 0.04,
  tone2Duration: 0.34,
  repeatGap: 0.38,
  attackSeconds: 0.015,
  harmonicRatio: 0.24,
  peakGain: 0.55,
  callRepeatCount: 3,
  testRepeatCount: 1,
});

export const CALL_VIBRATION_PATTERN = Object.freeze([220, 120, 220, 120, 320]);
export const TEST_VIBRATION_PATTERN = Object.freeze([120]);

const STORAGE_ALERTED_KEY = 'queueless_alerted_calls';
const STORAGE_ACK_KEY = 'queueless_ack_calls';
const STORAGE_ALERTS_PREF_KEY = 'queueless_alerts_pref';
const MAX_STORED_KEYS = 30;

export function buildCallEventKey({ tokenCode, calledAt } = {}) {
  const safeCode = String(tokenCode || '').trim() || 'UNKNOWN';
  if (calledAt && typeof calledAt === 'string' && calledAt.trim()) {
    return `${safeCode}::${calledAt.trim()}`;
  }
  return `${safeCode}::called`;
}

function readStoredList(storage, key) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writeStoredList(storage, key, list) {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(list.slice(-MAX_STORED_KEYS)));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export function createCallAlertDeduper(storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null) {
  const seen = new Set(readStoredList(storage, STORAGE_ALERTED_KEY));
  const acknowledged = new Set(readStoredList(storage, STORAGE_ACK_KEY));

  function persistSeen() {
    writeStoredList(storage, STORAGE_ALERTED_KEY, [...seen]);
  }

  function persistAck() {
    writeStoredList(storage, STORAGE_ACK_KEY, [...acknowledged]);
  }

  return {
    hasAlerted(key) {
      return Boolean(key && seen.has(key));
    },
    markAlerted(key) {
      if (!key) return;
      seen.add(key);
      persistSeen();
    },
    shouldAlert(key) {
      if (!key || seen.has(key)) return false;
      seen.add(key);
      persistSeen();
      return true;
    },
    isAcknowledged(key) {
      return Boolean(key && acknowledged.has(key));
    },
    acknowledge(key) {
      if (!key) return;
      acknowledged.add(key);
      seen.add(key);
      persistAck();
      persistSeen();
    },
  };
}

export function readAlertsPreference(storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null) {
  if (!storage) return false;
  try {
    return storage.getItem(STORAGE_ALERTS_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeAlertsPreference(
  enabled,
  storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
) {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_ALERTS_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage restrictions
  }
}

export function triggerVibration(
  pattern = CALL_VIBRATION_PATTERN,
  nav = typeof navigator !== 'undefined' ? navigator : null,
) {
  if (!nav || typeof nav.vibrate !== 'function') return false;
  try {
    return Boolean(nav.vibrate(pattern));
  } catch {
    return false;
  }
}

/**
 * Schedules a single pleasant two-tone bell tone (fundamental + soft 2nd harmonic)
 * cleanly on the Web Audio clock with attack/release ramps to avoid clicks.
 */
function scheduleBellTone(ctx, destination, { frequency, harmonicFrequency, startTime, duration, peakGain }) {
  const fundamental = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const fundGain = ctx.createGain();
  const harmGain = ctx.createGain();

  fundamental.type = 'sine';
  fundamental.frequency.setValueAtTime(frequency, startTime);

  harmonic.type = 'triangle';
  harmonic.frequency.setValueAtTime(harmonicFrequency, startTime);

  const attackEnd = startTime + CHIME_TIMING.attackSeconds;
  const sustainEnd = startTime + Math.max(CHIME_TIMING.attackSeconds + 0.04, duration * 0.45);
  const stopTime = startTime + duration;

  fundGain.gain.setValueAtTime(0.0001, startTime);
  fundGain.gain.linearRampToValueAtTime(peakGain, attackEnd);
  fundGain.gain.linearRampToValueAtTime(peakGain * 0.72, sustainEnd);
  fundGain.gain.exponentialRampToValueAtTime(0.0001, stopTime);

  const harmPeak = peakGain * CHIME_TIMING.harmonicRatio;
  harmGain.gain.setValueAtTime(0.0001, startTime);
  harmGain.gain.linearRampToValueAtTime(harmPeak, attackEnd);
  harmGain.gain.exponentialRampToValueAtTime(0.0001, stopTime);

  fundamental.connect(fundGain);
  harmonic.connect(harmGain);
  fundGain.connect(destination);
  harmGain.connect(destination);

  fundamental.start(startTime);
  harmonic.start(startTime);
  fundamental.stop(stopTime + 0.02);
  harmonic.stop(stopTime + 0.02);
}

/**
 * Schedules the two-tone chime `repeatCount` times with short gaps using ctx.currentTime.
 * Returns the scheduled total duration in milliseconds.
 */
export function scheduleTwoToneChimeSequence(ctx, { repeatCount = CHIME_TIMING.callRepeatCount } = {}) {
  const safeRepeats = Math.max(1, Math.min(5, Math.floor(Number(repeatCount) || 1)));
  const chimeDuration = CHIME_TIMING.tone1Duration + CHIME_TIMING.toneGap + CHIME_TIMING.tone2Duration;
  const stride = chimeDuration + CHIME_TIMING.repeatGap;
  const baseStart = (Number(ctx.currentTime) || 0) + 0.02;

  // Use a subtle compressor when available so harmonics never clip on phone speakers
  let outputNode = ctx.destination;
  if (typeof ctx.createDynamicsCompressor === 'function') {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-12, baseStart);
    comp.knee.setValueAtTime(18, baseStart);
    comp.ratio.setValueAtTime(4, baseStart);
    comp.attack.setValueAtTime(0.005, baseStart);
    comp.release.setValueAtTime(0.15, baseStart);
    comp.connect(ctx.destination);
    outputNode = comp;
  }

  for (let i = 0; i < safeRepeats; i += 1) {
    const chimeStart = baseStart + i * stride;
    scheduleBellTone(ctx, outputNode, {
      frequency: CHIME_FREQUENCIES.firstFundamental,
      harmonicFrequency: CHIME_FREQUENCIES.firstHarmonic,
      startTime: chimeStart,
      duration: CHIME_TIMING.tone1Duration,
      peakGain: CHIME_TIMING.peakGain * 0.92,
    });
    scheduleBellTone(ctx, outputNode, {
      frequency: CHIME_FREQUENCIES.secondFundamental,
      harmonicFrequency: CHIME_FREQUENCIES.secondHarmonic,
      startTime: chimeStart + CHIME_TIMING.tone1Duration + CHIME_TIMING.toneGap,
      duration: CHIME_TIMING.tone2Duration,
      peakGain: CHIME_TIMING.peakGain,
    });
  }

  const totalSec = safeRepeats * chimeDuration + Math.max(0, safeRepeats - 1) * CHIME_TIMING.repeatGap + 0.06;
  return Math.round(totalSec * 1000);
}

/**
 * Creates a reusable AudioContext lifecycle controller for a customer token page.
 * Dependencies are injectable for deterministic automated testing.
 */
export function createTurnAudioController({
  getAudioContextCtor = () =>
    typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null,
  nav = typeof navigator !== 'undefined' ? navigator : null,
  onStateChange = () => {},
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  let ctx = null;
  let state = 'idle'; // 'idle' | 'enabled' | 'blocked' | 'error' | 'unsupported'
  let lastError = '';
  let playingTimer = null;
  let isPlaying = false;
  let stateListener = null;

  function emit(nextState, errorMessage = '') {
    state = nextState;
    lastError = errorMessage;
    onStateChange({ state, error: lastError });
  }

  function detachListener() {
    if (ctx && stateListener && typeof ctx.removeEventListener === 'function') {
      try {
        ctx.removeEventListener('statechange', stateListener);
      } catch {
        // Ignore listener removal errors
      }
    }
    stateListener = null;
  }

  function ensureContext() {
    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) {
      emit('unsupported', 'Audio alerts are not supported in this browser.');
      return null;
    }

    if (!ctx || ctx.state === 'closed') {
      detachListener();
      ctx = new AudioCtx();
      stateListener = () => {
        if (!ctx) return;
        if (ctx.state === 'running') {
          if (state !== 'enabled') emit('enabled', '');
        } else if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
          if (state === 'enabled') {
            emit('blocked', 'Audio paused by your browser. Tap "Test sound" to resume.');
          }
        }
      };
      if (typeof ctx.addEventListener === 'function') {
        ctx.addEventListener('statechange', stateListener);
      }
    }
    return ctx;
  }

  async function ensureRunning() {
    const activeCtx = ensureContext();
    if (!activeCtx) {
      return { ok: false, ctx: null, state, error: lastError };
    }

    try {
      if (activeCtx.state === 'suspended' || activeCtx.state === 'interrupted') {
        if (typeof activeCtx.resume === 'function') {
          await activeCtx.resume();
        }
      }
    } catch (err) {
      emit('blocked', err?.message || 'Browser blocked audio playback. Tap "Test sound" to allow sound.');
      return { ok: false, ctx: activeCtx, state, error: lastError };
    }

    if (activeCtx.state !== 'running') {
      emit('blocked', 'Audio is paused by the browser. Tap "Test sound" to unlock sound.');
      return { ok: false, ctx: activeCtx, state, error: lastError };
    }

    emit('enabled', '');
    return { ok: true, ctx: activeCtx, state, error: '' };
  }

  function markPlaying(durationMs) {
    if (playingTimer) clearTimer(playingTimer);
    isPlaying = true;
    playingTimer = setTimer(() => {
      isPlaying = false;
      playingTimer = null;
    }, durationMs);
  }

  async function playSequence({ repeatCount, vibratePattern, skipIfPlaying = false }) {
    if (skipIfPlaying && isPlaying) {
      return { ok: true, skipped: true, state, error: '', vibrated: false };
    }

    const vibrated = vibratePattern ? triggerVibration(vibratePattern, nav) : false;
    const ready = await ensureRunning();
    if (!ready.ok || !ready.ctx) {
      return { ok: false, skipped: false, state: ready.state, error: ready.error, vibrated };
    }

    try {
      const durationMs = scheduleTwoToneChimeSequence(ready.ctx, { repeatCount });
      markPlaying(durationMs);
      return { ok: true, skipped: false, state: 'enabled', error: '', durationMs, vibrated };
    } catch (err) {
      const msg = err?.message || 'Unable to play notification sound.';
      emit('error', msg);
      return { ok: false, skipped: false, state: 'error', error: msg, vibrated };
    }
  }

  return {
    getState() {
      return { state, error: lastError, contextState: ctx?.state || 'none' };
    },
    async enable({ playConfirmation = true } = {}) {
      if (!playConfirmation) {
        const ready = await ensureRunning();
        return { ok: ready.ok, state: ready.state, error: ready.error, vibrated: false };
      }
      return playSequence({
        repeatCount: CHIME_TIMING.testRepeatCount,
        vibratePattern: TEST_VIBRATION_PATTERN,
        skipIfPlaying: false,
      });
    },
    async testSound() {
      return playSequence({
        repeatCount: CHIME_TIMING.testRepeatCount,
        vibratePattern: TEST_VIBRATION_PATTERN,
        skipIfPlaying: false,
      });
    },
    async playCallAlert() {
      return playSequence({
        repeatCount: CHIME_TIMING.callRepeatCount,
        vibratePattern: CALL_VIBRATION_PATTERN,
        skipIfPlaying: true,
      });
    },
    async resumeIfSuspended() {
      if (!ctx || ctx.state === 'closed') return { ok: false, state };
      if (ctx.state === 'running') return { ok: true, state: 'enabled' };
      return ensureRunning();
    },
    dispose() {
      if (playingTimer) {
        clearTimer(playingTimer);
        playingTimer = null;
      }
      isPlaying = false;
      detachListener();
      if (ctx && ctx.state !== 'closed' && typeof ctx.close === 'function') {
        try {
          ctx.close().catch(() => {});
        } catch {
          // Ignore close errors
        }
      }
      ctx = null;
    },
  };
}
