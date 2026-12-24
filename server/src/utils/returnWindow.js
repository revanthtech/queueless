/**
 * Shared estimated return-window calculation helpers.
 * Strictly enforces range-only estimates — never exact promised wait times.
 */

const FIVE_MIN_MS = 5 * 60 * 1000;

export function roundUpTo5Minutes(date) {
  return new Date(Math.ceil(date.getTime() / FIVE_MIN_MS) * FIVE_MIN_MS);
}

export function formatServiceDate(date, timeZone = 'UTC') {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function computeInitialReturnWindow({
  now = new Date(),
  tokensAhead = 0,
  activeCounters = 0,
  defaultServiceMinutes = 10,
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

  const effectiveCounters = Math.max(1, activeCounters);
  const expectedMinutes = (tokensAhead * defaultServiceMinutes) / effectiveCounters + currentDelayMinutes;
  const rawSpread = Math.round(defaultServiceMinutes * 0.6 + Math.min(tokensAhead, 10) * 1.5);
  const spreadMinutes = Math.max(minSpread, Math.min(maxSpread, rawSpread));

  const lowMinutes = Math.max(0, Math.round(expectedMinutes - spreadMinutes * 0.4));
  const highMinutes = Math.max(lowMinutes + minSpread, Math.round(expectedMinutes + spreadMinutes * 0.6));

  const startDate = roundUpTo5Minutes(new Date(now.getTime() + lowMinutes * 60 * 1000));
  const endDate = roundUpTo5Minutes(new Date(now.getTime() + highMinutes * 60 * 1000));
  const promptDate = new Date(startDate.getTime() - Math.max(0, travelTimeBufferMinutes) * 60 * 1000);

  return {
    isPaused: false,
    waitRangeLabel: `${lowMinutes} – ${highMinutes} min range`,
    estimatedReturnWindowStart: startDate.toISOString(),
    estimatedReturnWindowEnd: endDate.toISOString(),
    recommendedReturnPromptAt: promptDate.toISOString(),
    predictionNote: 'Estimated window only; times may shift based on live queue conditions.',
  };
}
