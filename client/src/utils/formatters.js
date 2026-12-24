/**
 * Formatting helpers enforcing QueueLess's non-negotiable domain rule:
 * Always express predicted times as estimated return windows (never exact promises).
 */

export function formatReturnWindow(startLabel, endLabel) {
  if (!startLabel || !endLabel) {
    return 'Window temporarily unavailable';
  }
  return `${startLabel} – ${endLabel}`;
}

export function formatTravelBufferNote(bufferMinutes, promptTimeLabel) {
  if (!bufferMinutes || bufferMinutes <= 0) {
    return 'No travel-time buffer set. Plan to arrive inside your estimated window.';
  }
  if (!promptTimeLabel) {
    return `${bufferMinutes} min travel buffer`;
  }
  return `With a ${bufferMinutes} min trip back, aim to leave around ${promptTimeLabel}.`;
}

export function formatWindowDisclaimer() {
  return 'Estimated window only — times may shift with live queue conditions.';
}

/**
 * Formats minutes since midnight (e.g., 665 -> "11:05 AM") for local preview calculations.
 */
export function formatMinutesAsTime(totalMinutes) {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${String(minutes).padStart(2, '0')} ${period}`;
}

export function formatIsoTimeLocal(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

export function formatIsoTimeInTimezone(isoString, timeZone = 'UTC') {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const safeTz = (() => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone });
      return timeZone;
    } catch {
      return 'UTC';
    }
  })();
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: safeTz,
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

export function cn(...classes) {
  return classes.filter(Boolean).join(' ');
}
