import { formatIsoTimeInTimezone } from './formatters.js';

/**
 * Computes timezone-aware departure guidance strictly on the establishment's IANA timezone.
 * Never shows a past departure clock time — returns "HEAD BACK NOW" whenever departure <= now.
 */
export function getDepartureGuidance({
  windowStartIso,
  travelTimeBufferMinutes = 0,
  timeZone = 'UTC',
  nowMs = Date.now(),
}) {
  if (!windowStartIso) {
    return { status: 'UNAVAILABLE', label: null, formattedTime: null, timeZone };
  }

  const startMs = new Date(windowStartIso).getTime();
  if (Number.isNaN(startMs)) {
    return { status: 'UNAVAILABLE', label: null, formattedTime: null, timeZone };
  }

  const safeBuffer = Math.max(0, Number(travelTimeBufferMinutes) || 0);
  const departureMs = startMs - safeBuffer * 60 * 1000;

  if (departureMs <= nowMs) {
    return {
      status: 'NOW',
      label: 'HEAD BACK NOW',
      formattedTime: null,
      timeZone,
    };
  }

  const formatted = formatIsoTimeInTimezone(new Date(departureMs).toISOString(), timeZone);
  return {
    status: 'LATER',
    label: formatted,
    formattedTime: formatted,
    timeZone,
  };
}

/**
 * Clear 4-step queue progress model: Issued -> Verified -> Called -> Served.
 * Handles terminal/exception states without showing misleading active progress.
 */
export function computeQueueProgress({ status }) {
  const stepStates = {
    WAITING: { activeIndex: 0, completedCount: 1, tone: 'normal', label: 'Waiting in queue' },
    NOTIFIED: { activeIndex: 0, completedCount: 1, tone: 'normal', label: 'Return window approaching' },
    DELAYED: { activeIndex: 0, completedCount: 1, tone: 'warn', label: 'Delayed — monitoring queue' },
    REQUEUED: { activeIndex: 0, completedCount: 1, tone: 'warn', label: 'Re-queued — verify on return' },
    ARRIVED_VERIFIED: { activeIndex: 1, completedCount: 2, tone: 'ready', label: 'Arrival verified — ready to be called' },
    CALLED: { activeIndex: 2, completedCount: 3, tone: 'urgent', label: 'Your turn now' },
    IN_SERVICE: { activeIndex: 3, completedCount: 3, tone: 'active', label: 'Currently being served' },
    COMPLETED: { activeIndex: 3, completedCount: 4, tone: 'done', label: 'Service completed' },
    ABSENT: { activeIndex: 1, completedCount: 1, tone: 'warn', label: 'Marked absent — verify at desk' },
    MISSED: { activeIndex: -1, completedCount: 1, tone: 'closed', label: 'Turn missed' },
    CANCELLED: { activeIndex: -1, completedCount: 0, tone: 'closed', label: 'Token cancelled' },
    EXPIRED: { activeIndex: -1, completedCount: 0, tone: 'closed', label: 'Token expired' },
  };

  const state = stepStates[status] || stepStates.WAITING;
  const labels = ['Issued', 'Verified', 'Called', 'Served'];
  const steps = labels.map((label, idx) => ({
    label,
    completed: state.completedCount > idx,
    current: state.activeIndex === idx && state.tone !== 'done',
  }));

  return {
    ...state,
    steps,
  };
}

/**
 * Produces high-priority top banner copy for call, service, completion, cancellation, and missed states.
 * Returns null while quietly waiting so the screen stays calm and uncluttered.
 */
export function getCallAlertContent(token) {
  if (!token) return null;
  const counterText = token.counter_label ? token.counter_label : 'the service desk';

  switch (token.status) {
    case 'CALLED':
      return {
        kind: 'CALLED',
        sticky: true,
        headline: 'YOUR TURN NOW',
        message: `Please proceed to ${counterText}`,
        role: 'alert',
        ariaLive: 'assertive',
      };
    case 'IN_SERVICE':
      return {
        kind: 'IN_SERVICE',
        sticky: true,
        headline: 'You are being served',
        message: `In service at ${counterText}.`,
        role: 'status',
        ariaLive: 'polite',
      };
    case 'COMPLETED':
      return {
        kind: 'COMPLETED',
        sticky: false,
        headline: 'Service completed',
        message: 'Thank you for using QueueLess. This token is now closed.',
        role: 'status',
        ariaLive: 'polite',
      };
    case 'CANCELLED':
      return {
        kind: 'CANCELLED',
        sticky: false,
        headline: 'Token / call cancelled',
        message: 'This token is no longer active. Speak with desk staff if you still need service.',
        role: 'alert',
        ariaLive: 'polite',
      };
    case 'ABSENT':
      return {
        kind: 'ABSENT',
        sticky: false,
        headline: 'Marked absent',
        message: 'You were not checked in when called. Scan the desk Arrival QR or ask staff about re-queueing.',
        role: 'alert',
        ariaLive: 'polite',
      };
    case 'MISSED':
      return {
        kind: 'MISSED',
        sticky: false,
        headline: 'Turn missed',
        message: 'Maximum missed turns reached. Scan the entrance QR code to get a new token if needed.',
        role: 'alert',
        ariaLive: 'polite',
      };
    default:
      return null;
  }
}
