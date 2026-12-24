/**
 * Deterministic Smart Return-Time Prediction Engine (Zero ML dependencies).
 * Always produces conservative estimated return windows — never guaranteed exact times.
 */

const FIVE_MIN_MS = 5 * 60 * 1000;

function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return 0;
  if (sortedValues.length === 1) return sortedValues[0];
  const idx = (sortedValues.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const weight = idx - lo;
  return sortedValues[lo] * (1 - weight) + sortedValues[hi] * weight;
}

function roundFloor5Min(date) {
  return new Date(Math.floor(date.getTime() / FIVE_MIN_MS) * FIVE_MIN_MS);
}

function roundCeil5Min(date) {
  return new Date(Math.ceil(date.getTime() / FIVE_MIN_MS) * FIVE_MIN_MS);
}

/**
 * Classifies a single candidate duration sample (in seconds) against baseline & history.
 */
export function isDurationSampleOutlier(durationSeconds, existingSeconds = [], baselineMinutes = 10) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return true;
  }
  const baselineSeconds = Math.max(60, baselineMinutes * 60);
  const hardMin = Math.max(30, baselineSeconds * 0.2);
  const hardMax = Math.max(baselineSeconds * 4, 90 * 60);

  if (durationSeconds < hardMin || durationSeconds > hardMax) {
    return true;
  }

  const validExisting = existingSeconds.filter((s) => Number.isFinite(s) && s >= hardMin && s <= hardMax);
  if (validExisting.length < 4) {
    return durationSeconds < baselineSeconds * 0.25 || durationSeconds > baselineSeconds * 3;
  }

  const sorted = [...validExisting].sort((a, b) => a - b);
  const q1 = percentile(sorted, 0.25);
  const q3 = percentile(sorted, 0.75);
  const iqr = Math.max(q3 - q1, baselineSeconds * 0.25);
  const lower = Math.max(hardMin, q1 - 1.5 * iqr);
  const upper = Math.min(hardMax, q3 + 1.5 * iqr);

  return durationSeconds < lower || durationSeconds > upper;
}

/**
 * Filters raw sample rows safely and produces a robust blended duration estimate in minutes.
 */
export function estimateServiceDuration({ samples = [], defaultServiceMinutes = 10 }) {
  const baselineMinutes = Math.max(1, Number(defaultServiceMinutes) || 10);
  const rawSeconds = samples
    .filter((s) => s && s.is_outlier !== 1 && Number.isFinite(s.duration_seconds) && s.duration_seconds > 0)
    .map((s) => s.duration_seconds);

  if (rawSeconds.length === 0) {
    return {
      effectiveMinutes: baselineMinutes,
      stdDevMinutes: baselineMinutes * 0.25,
      sampleCount: 0,
      outlierCount: samples.length,
    };
  }

  // Secondary defensive IQR pass so even manually inserted stale bad samples cannot skew results
  const baselineSeconds = baselineMinutes * 60;
  const hardMin = Math.max(30, baselineSeconds * 0.2);
  const hardMax = Math.max(baselineSeconds * 4, 90 * 60);
  const bounded = rawSeconds.filter((s) => s >= hardMin && s <= hardMax);

  let cleanSeconds = bounded;
  if (bounded.length >= 4) {
    const sorted = [...bounded].sort((a, b) => a - b);
    const q1 = percentile(sorted, 0.25);
    const q3 = percentile(sorted, 0.75);
    const iqr = Math.max(q3 - q1, baselineSeconds * 0.25);
    const lower = Math.max(hardMin, q1 - 1.5 * iqr);
    const upper = Math.min(hardMax, q3 + 1.5 * iqr);
    const fenced = sorted.filter((s) => s >= lower && s <= upper);
    if (fenced.length > 0) {
      cleanSeconds = fenced;
    }
  }

  if (cleanSeconds.length === 0) {
    return {
      effectiveMinutes: baselineMinutes,
      stdDevMinutes: baselineMinutes * 0.25,
      sampleCount: 0,
      outlierCount: samples.length,
    };
  }

  const sortedClean = [...cleanSeconds].sort((a, b) => a - b);
  const medianMinutes = percentile(sortedClean, 0.5) / 60;
  const meanMinutes = sortedClean.reduce((acc, s) => acc + s / 60, 0) / sortedClean.length;
  const variance =
    sortedClean.reduce((acc, s) => {
      const diff = s / 60 - meanMinutes;
      return acc + diff * diff;
    }, 0) / sortedClean.length;
  const stdDevMinutes = Math.sqrt(variance);

  // Smoothly blend empirical median with admin baseline (max 80% empirical weight)
  const empiricalWeight = Math.min(0.8, sortedClean.length / (sortedClean.length + 5));
  const effectiveMinutes = Math.max(
    1,
    empiricalWeight * medianMinutes + (1 - empiricalWeight) * baselineMinutes,
  );

  return {
    effectiveMinutes: Number(effectiveMinutes.toFixed(2)),
    stdDevMinutes: Number(stdDevMinutes.toFixed(2)),
    sampleCount: sortedClean.length,
    outlierCount: samples.length - sortedClean.length,
  };
}

/**
 * Computes average remaining work (minutes) across currently IN_SERVICE tokens.
 * Conservative floor (25% of expected duration) avoids overly optimistic "return right now" cues.
 */
export function computeInServiceRemainingMinutes({ inServiceTokens = [], effectiveDurationMinutes, now }) {
  if (!inServiceTokens.length) return 0;
  const nowMs = now.getTime();
  const minFloor = effectiveDurationMinutes * 0.25;

  const remainingList = inServiceTokens.map((t) => {
    const startIso = t.service_started_at || t.called_at;
    if (!startIso) return effectiveDurationMinutes;
    const startedMs = new Date(startIso).getTime();
    if (Number.isNaN(startedMs)) return effectiveDurationMinutes;
    const elapsedMin = Math.max(0, (nowMs - startedMs) / 60000);
    return Math.max(minFloor, effectiveDurationMinutes - elapsedMin);
  });

  const totalRemaining = remainingList.reduce((sum, v) => sum + v, 0);
  return totalRemaining / inServiceTokens.length;
}

/**
 * Computes a conservative, uncertainty-aware Estimated Return Window.
 */
export function computeDynamicReturnWindow({
  now = new Date(),
  tokensAhead = 0,
  activeCounters = 0,
  serviceAcceptingTokens = true,
  inServiceTokens = [],
  effectiveDurationMinutes = 10,
  durationStdDevMinutes = 2.5,
  sampleCount = 0,
  currentDelayMinutes = 0,
  travelTimeBufferMinutes = 0,
  settings = {},
}) {
  const minSpread = settings.min_window_spread_minutes ?? 10;
  const maxSpread = settings.max_window_spread_minutes ?? 30;

  if (activeCounters <= 0) {
    return {
      isPaused: true,
      waitRangeLabel: 'Queue paused — no active counters',
      estimatedReturnWindowStart: null,
      estimatedReturnWindowEnd: null,
      recommendedReturnPromptAt: null,
      predictionNote: 'No active counters right now. Estimated window will update once service resumes.',
    };
  }

  const safeCounters = Math.max(1, activeCounters);
  const safeAhead = Math.max(0, tokensAhead);
  const safeDelay = Math.max(0, currentDelayMinutes);

  const inServiceRemaining = computeInServiceRemainingMinutes({
    inServiceTokens,
    effectiveDurationMinutes,
    now,
  });

  const queueWorkMinutes = (safeAhead * effectiveDurationMinutes) / safeCounters;
  const progressAllowance = inServiceTokens.length > 0 ? inServiceRemaining / safeCounters : 0;
  const expectedMinutes = queueWorkMinutes + progressAllowance + safeDelay;

  // Uncertainty widens with variability, queue depth, and scarce historical samples
  const lowHistoryPenalty = sampleCount < 5 ? (5 - sampleCount) * 1.0 : 0;
  const rawSpread =
    durationStdDevMinutes * 1.6 +
    effectiveDurationMinutes * 0.35 +
    Math.min(safeAhead, 15) * 1.2 +
    lowHistoryPenalty;
  const spreadMinutes = Math.max(minSpread, Math.min(maxSpread, Math.round(rawSpread)));

  // Slight conservative bias (35% below expected, 65% above) reduces missed-turn risk
  const lowMinutes = Math.max(0, Math.round(expectedMinutes - spreadMinutes * 0.35));
  const highMinutes = Math.max(
    lowMinutes + minSpread,
    Math.round(expectedMinutes + spreadMinutes * 0.65),
  );

  const startDate = roundFloor5Min(new Date(now.getTime() + lowMinutes * 60 * 1000));
  const rawEndDate = roundCeil5Min(new Date(now.getTime() + highMinutes * 60 * 1000));
  const minEndMs = startDate.getTime() + minSpread * 60 * 1000;
  const endDate = new Date(Math.max(rawEndDate.getTime(), minEndMs));

  const clampedBuffer = Math.max(0, Number(travelTimeBufferMinutes) || 0);
  const promptDate = new Date(startDate.getTime() - clampedBuffer * 60 * 1000);

  return {
    isPaused: !serviceAcceptingTokens && activeCounters <= 0,
    waitRangeLabel: `${lowMinutes} – ${highMinutes} min range`,
    estimatedReturnWindowStart: startDate.toISOString(),
    estimatedReturnWindowEnd: endDate.toISOString(),
    recommendedReturnPromptAt: promptDate.toISOString(),
    predictionNote:
      safeDelay > 0
        ? 'Estimated window includes an active delay notice and may shift with live queue conditions.'
        : 'Estimated window only; times may shift based on live queue conditions.',
  };
}

/**
 * Hysteresis check preventing noisy churn on insignificant fluctuations (< 5 min).
 */
export function shouldUpdateWindow({
  previousStartIso,
  previousEndIso,
  nextStartIso,
  nextEndIso,
  minShiftMinutes = 5,
}) {
  // Transitioning between paused (null) and active window always updates
  if (Boolean(previousStartIso) !== Boolean(nextStartIso)) return true;
  if (!previousStartIso && !nextStartIso) return false;

  const prevStartMs = new Date(previousStartIso).getTime();
  const nextStartMs = new Date(nextStartIso).getTime();
  const prevEndMs = new Date(previousEndIso).getTime();
  const nextEndMs = new Date(nextEndIso).getTime();
  const thresholdMs = minShiftMinutes * 60 * 1000;

  return (
    Math.abs(nextStartMs - prevStartMs) >= thresholdMs ||
    Math.abs(nextEndMs - prevEndMs) >= thresholdMs
  );
}

/**
 * Computes timezone-aware departure guidance from the establishment's IANA timezone.
 * Never returns a past departure clock time — returns "HEAD BACK NOW" when due or past.
 */
export function computeDepartureGuidance({
  now = new Date(),
  windowStartIso,
  travelTimeBufferMinutes = 0,
  timeZone = 'UTC',
}) {
  const safeTz = (() => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone });
      return timeZone;
    } catch {
      return 'UTC';
    }
  })();

  if (!windowStartIso) {
    return {
      shouldHeadBackNow: false,
      isPastOrNow: false,
      rawRecommendedAtIso: null,
      displayTimeLabel: null,
      timeZone: safeTz,
    };
  }

  const startMs = new Date(windowStartIso).getTime();
  if (Number.isNaN(startMs)) {
    return {
      shouldHeadBackNow: false,
      isPastOrNow: false,
      rawRecommendedAtIso: null,
      displayTimeLabel: null,
      timeZone: safeTz,
    };
  }

  const clampedBuffer = Math.max(0, Number(travelTimeBufferMinutes) || 0);
  const departureMs = startMs - clampedBuffer * 60 * 1000;
  const rawRecommendedAtIso = new Date(departureMs).toISOString();

  if (departureMs <= now.getTime()) {
    return {
      shouldHeadBackNow: true,
      isPastOrNow: true,
      rawRecommendedAtIso,
      displayTimeLabel: 'HEAD BACK NOW',
      timeZone: safeTz,
    };
  }

  const formatted = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: safeTz,
  }).format(new Date(departureMs));

  return {
    shouldHeadBackNow: false,
    isPastOrNow: false,
    rawRecommendedAtIso,
    displayTimeLabel: formatted,
    timeZone: safeTz,
  };
}

/**
 * Formats a concise human-readable range note for DELAY_ALERT messages in the establishment's IANA timezone.
 */
export function formatDelayShiftMessage({ windowStartIso, windowEndIso, delayReason, timeZone = 'UTC' }) {
  const safeTz = (() => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone });
      return timeZone;
    } catch {
      return 'UTC';
    }
  })();
  const formatHhMm = (iso) => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: safeTz,
      }).format(new Date(iso));
    } catch {
      return iso.slice(11, 16);
    }
  };
  const rangePart =
    windowStartIso && windowEndIso
      ? ` Updated estimated window: ${formatHhMm(windowStartIso)} – ${formatHhMm(windowEndIso)} (${safeTz}).`
      : ' Service is temporarily paused; we will update you when counters resume.';
  const reasonPart = delayReason ? ` Note: ${delayReason}` : '';
  return `Queue conditions shifted your return window.${rangePart}${reasonPart}`;
}

/**
 * Decides whether a DELAY_ALERT should be created, preventing noisy/duplicate alerts.
 */
export function shouldEmitDelayAlert({
  previousStartIso,
  nextStartIso,
  thresholdMinutes = 10,
  latestAlertMessage = null,
  candidateMessage = '',
}) {
  if (!previousStartIso || !nextStartIso) return false;
  const shiftMinutes = (new Date(nextStartIso).getTime() - new Date(previousStartIso).getTime()) / 60000;
  if (shiftMinutes < thresholdMinutes) return false;
  if (latestAlertMessage && latestAlertMessage === candidateMessage) return false;
  return true;
}
