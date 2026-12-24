import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Megaphone,
  Navigation,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { ConnectionStatusBadge } from '../../components/common/ConnectionStatusBadge';
import { QrScanner } from '../../components/common/QrScanner';
import { StatusBadge, PriorityBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { LoadingState } from '../../components/ui/LoadingState';
import { apiClient } from '../../services/apiClient';
import { useTokenRealtime } from '../../hooks/useTokenRealtime';
import { formatIsoTimeInTimezone, cn } from '../../utils/formatters';
import {
  getDepartureGuidance,
  computeQueueProgress,
  getCallAlertContent,
} from '../../utils/departureGuidance';
import {
  buildCallEventKey,
  createCallAlertDeduper,
  createTurnAudioController,
  readAlertsPreference,
  writeAlertsPreference,
} from '../../utils/turnAlerts';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const VERIFIABLE_STATUSES = new Set(['WAITING', 'NOTIFIED', 'DELAYED', 'ABSENT', 'REQUEUED']);
const BUFFER_OPTIONS = [0, 5, 10, 15, 20, 30];

export function LiveTokenPage() {
  const { trackingToken } = useParams();
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const clockOffsetMsRef = useRef(0);

  const [showArrivalScanner, setShowArrivalScanner] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [savingBuffer, setSavingBuffer] = useState(false);
  const [feedback, setFeedback] = useState(null); // { kind: 'success'|'error', message }

  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [audioStatus, setAudioStatus] = useState(() => {
    if (typeof window === 'undefined') return { state: 'idle', error: '' };
    const hadPref = readAlertsPreference();
    if (hadPref) {
      return {
        state: 'blocked',
        error: 'Tap "Enable alerts" or "Test sound" to resume audio after refreshing.',
      };
    }
    return { state: 'idle', error: '' };
  });
  const [testingSound, setTestingSound] = useState(false);
  const [ackCallKey, setAckCallKey] = useState(null);
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );

  const alertsEnabledRef = useRef(false);
  alertsEnabledRef.current = alertsEnabled;
  const connectionStateRef = useRef('connecting');
  const tokenRef = useRef(null);
  tokenRef.current = token;
  const hasInitialLoadedRef = useRef(false);
  const deduperRef = useRef(null);
  const audioRef = useRef(null);

  if (!deduperRef.current) {
    deduperRef.current = createCallAlertDeduper(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    );
  }

  // Persistent reusable AudioContext lifecycle (never recreated or closed between chimes)
  useEffect(() => {
    const controller = createTurnAudioController({
      onStateChange: ({ state, error: audioErr }) => {
        setAudioStatus({ state, error: audioErr || '' });
      },
    });
    audioRef.current = controller;

    return () => {
      controller.dispose();
      audioRef.current = null;
    };
  }, []);

  // Re-resume suspended AudioContext cleanly on the user's next gesture when alerts are enabled
  useEffect(() => {
    if (!alertsEnabled || typeof window === 'undefined') return undefined;
    const handleGesture = () => {
      audioRef.current?.resumeIfSuspended();
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, [alertsEnabled]);

  useDocumentTitle(
    token
      ? token.status === 'CALLED'
        ? `YOUR TURN — ${token.token_code}`
        : `Token ${token.token_code}`
      : 'Your Digital Token',
  );

  // Periodically refresh local "now" (synced to server clock offset) so "HEAD BACK NOW" flips accurately
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now() + clockOffsetMsRef.current);
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const syncServerClock = useCallback((data) => {
    if (data?.server_now) {
      const serverMs = new Date(data.server_now).getTime();
      if (!Number.isNaN(serverMs)) {
        clockOffsetMsRef.current = serverMs - Date.now();
        setNowMs(serverMs);
      }
    }
  }, []);

  const triggerTurnAlert = useCallback(
    ({ tokenCode, calledAt, counterLabel }) => {
      if (!tokenCode || connectionStateRef.current === 'offline') return;
      const callKey = buildCallEventKey({ tokenCode, calledAt });
      if (!deduperRef.current?.shouldAlert(callKey)) {
        return;
      }

      if (alertsEnabledRef.current) {
        audioRef.current?.playCallAlert();
      }

      if (
        alertsEnabledRef.current &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          const counterText = counterLabel || 'the service desk';
          new Notification(`YOUR TURN NOW — ${tokenCode}`, {
            body: `Please proceed to ${counterText}.`,
            tag: `queueless-call-${callKey}`,
          });
        } catch {
          // Ignore browser notification restrictions
        }
      }
    },
    [],
  );

  const fetchToken = useCallback(
    async ({ silent = false } = {}) => {
      if (!trackingToken) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        const res = await apiClient.getCustomerToken(trackingToken);
        const data = res.data;
        syncServerClock(data);

        if (data?.status === 'CALLED') {
          const callKey = buildCallEventKey({
            tokenCode: data.token_code,
            calledAt: data.called_at,
          });
          if (!hasInitialLoadedRef.current) {
            // Do not replay sound on initial load / page refresh for an existing call
            deduperRef.current?.markAlerted(callKey);
          } else {
            // On silent reconnect resync, alert only if this is a brand-new unseen call
            triggerTurnAlert({
              tokenCode: data.token_code,
              calledAt: data.called_at,
              counterLabel: data.counter_label,
            });
          }
          if (deduperRef.current?.isAcknowledged(callKey)) {
            setAckCallKey(callKey);
          }
        }

        hasInitialLoadedRef.current = true;
        setToken(data);
        try {
          sessionStorage.setItem('queueless_last_tracking_token', trackingToken);
        } catch {
          // Ignore storage restrictions
        }
      } catch (err) {
        setError(err.message || 'Unable to load this digital token.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [trackingToken, syncServerClock, triggerTurnAlert],
  );

  useEffect(() => {
    hasInitialLoadedRef.current = false;
    fetchToken();
  }, [fetchToken]);

  const { connectionState } = useTokenRealtime({
    trackingToken,
    enabled: Boolean(token && !error),
    onTokenUpdated: (updated) => {
      syncServerClock(updated);
      const merged = tokenRef.current ? { ...tokenRef.current, ...updated } : updated;
      setToken(merged);
      if (merged?.status === 'CALLED') {
        triggerTurnAlert({
          tokenCode: merged.token_code,
          calledAt: merged.called_at,
          counterLabel: merged.counter_label,
        });
      }
    },
    onSummaryUpdated: (summary) => {
      setToken((prev) =>
        prev
          ? {
              ...prev,
              active_counters: summary.active_counters,
              currently_serving_codes: summary.currently_serving_codes,
            }
          : prev,
      );
    },
    onNotificationCreated: (note) => {
      setToken((prev) => {
        if (!prev) return prev;
        const existing = prev.notifications || [];
        if (note.event_id && existing.some((n) => n.event_id === note.event_id)) {
          return prev;
        }
        return {
          ...prev,
          notifications: [{ id: note.id || note.event_id || Date.now(), ...note }, ...existing].slice(0, 20),
        };
      });
      if (note?.notification_type === 'TURN_CALLED') {
        const current = tokenRef.current;
        triggerTurnAlert({
          tokenCode: current?.token_code,
          calledAt: note.created_at || current?.called_at,
          counterLabel: current?.counter_label,
        });
      }
    },
    onResync: () => {
      fetchToken({ silent: true });
    },
  });

  connectionStateRef.current = connectionState;

  async function enableTurnAlerts() {
    setFeedback(null);
    const audioResult = await audioRef.current?.enable({ playConfirmation: true });
    if (audioResult?.ok) {
      setAlertsEnabled(true);
      writeAlertsPreference(true);
    } else if (audioResult?.state === 'unsupported') {
      // Allow visual/browser notifications even if Web Audio is unsupported
      setAlertsEnabled(true);
      writeAlertsPreference(true);
    } else {
      setAlertsEnabled(true);
      writeAlertsPreference(true);
      setFeedback({
        kind: 'error',
        message: audioResult?.error || 'Browser blocked audio. Tap "Test sound" and check device volume.',
      });
    }

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        setNotifPermission(perm);
      } catch {
        setNotifPermission('denied');
      }
    }
  }

  async function handleTestSound() {
    if (testingSound) return;
    setTestingSound(true);
    setFeedback(null);
    try {
      const result = await audioRef.current?.testSound();
      if (result?.ok) {
        if (!alertsEnabled) {
          setAlertsEnabled(true);
          writeAlertsPreference(true);
        }
        setFeedback({
          kind: 'success',
          message: 'Test chime played — real turn calls play this louder chime 3× (respects device volume).',
        });
      } else {
        setFeedback({
          kind: 'error',
          message: result?.error || 'Could not play sound. Check browser permissions and device mute switch.',
        });
      }
    } finally {
      setTestingSound(false);
    }
  }

  function handleAcknowledgeCall() {
    if (!token || token.status !== 'CALLED') return;
    const callKey = buildCallEventKey({
      tokenCode: token.token_code,
      calledAt: token.called_at,
    });
    deduperRef.current?.acknowledge(callKey);
    setAckCallKey(callKey);
  }

  async function handleArrivalScan(qrToken) {
    setVerifying(true);
    setFeedback(null);
    try {
      const res = await apiClient.verifyArrival(trackingToken, qrToken);
      setFeedback({ kind: 'success', message: res.data.message });
      setShowArrivalScanner(false);
      await fetchToken({ silent: true });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err.message || 'Could not verify arrival. Please check the QR code and try again.',
      });
    } finally {
      setVerifying(false);
    }
  }

  async function handleBufferUpdate(minutes) {
    if (savingBuffer || !token || minutes === token.travel_time_buffer_minutes) return;
    setSavingBuffer(true);
    setFeedback(null);
    try {
      const res = await apiClient.updateTokenPreferences(trackingToken, minutes);
      syncServerClock(res.data);
      setToken(res.data);
      setFeedback({
        kind: 'success',
        message:
          minutes === 0
            ? 'Travel preference cleared. Your queue position did not change.'
            : `Travel preference set to ${minutes} min. Your queue position did not change.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err.message || 'Could not update your travel preference.',
      });
    } finally {
      setSavingBuffer(false);
    }
  }

  async function copyPrivateLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  const timeZone = token?.establishment_timezone || 'UTC';
  const canVerifyArrival = token && VERIFIABLE_STATUSES.has(token.status);
  const isActiveQueue = token && !['COMPLETED', 'CANCELLED', 'MISSED', 'EXPIRED'].includes(token.status);
  const callAlert = getCallAlertContent(token);
  const progress = token ? computeQueueProgress({ status: token.status }) : null;
  const startLabel = formatIsoTimeInTimezone(token?.estimated_return_window_start, timeZone);
  const endLabel = formatIsoTimeInTimezone(token?.estimated_return_window_end, timeZone);
  const departure = token
    ? getDepartureGuidance({
        windowStartIso: token.estimated_return_window_start,
        travelTimeBufferMinutes: token.travel_time_buffer_minutes,
        timeZone,
        nowMs,
      })
    : { status: 'UNAVAILABLE', label: null };

  const isOffline = connectionState === 'offline';
  const currentCallKey =
    token?.status === 'CALLED'
      ? buildCallEventKey({ tokenCode: token.token_code, calledAt: token.called_at })
      : null;
  const isCallAcknowledged = Boolean(
    currentCallKey && (ackCallKey === currentCallKey || deduperRef.current?.isAcknowledged(currentCallKey)),
  );
  const showCallAlertBanner = Boolean(callAlert && !(callAlert.kind === 'CALLED' && isCallAcknowledged));

  return (
    <DashboardLayout role="customer">
      {loading && <LoadingState label="Loading your digital token…" />}

      {!loading && error && (
        <Card className="max-w-lg mx-auto border-rose-200 bg-rose-50/50">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 mt-0.5 shrink-0 text-rose-700" aria-hidden="true" />
            <div>
              <h1 className="text-base font-semibold text-ink-900">Token link unavailable</h1>
              <p className="mt-1 text-sm text-ink-700">{error}</p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <Button onClick={() => fetchToken()} variant="secondary">
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Try again
                </Button>
                <Button as={Link} to="/register">
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  Scan entry QR
                </Button>
              </div>
            </div>
          </div>
        </Card>
      )}

      {!loading && !error && token && (
        <div className="mx-auto max-w-2xl space-y-4">
          {/* 1. HIGHEST PRIORITY — Sticky Staff Call Alert Banner */}
          {showCallAlertBanner && (
            <div
              role={callAlert.role}
              aria-live={callAlert.ariaLive}
              className={cn(
                'rounded-2xl border-2 p-4 sm:p-5 shadow-md',
                callAlert.sticky && 'sticky top-2 z-40',
                callAlert.kind === 'CALLED' && 'border-emerald-700 bg-emerald-600 text-white',
                callAlert.kind === 'IN_SERVICE' && 'border-brand-700 bg-brand-600 text-white',
                callAlert.kind === 'COMPLETED' && 'border-emerald-300 bg-emerald-50 text-emerald-950',
                callAlert.kind === 'CANCELLED' && 'border-rose-300 bg-rose-50 text-rose-950',
                callAlert.kind === 'ABSENT' && 'border-amber-400 bg-amber-50 text-amber-950',
                callAlert.kind === 'MISSED' && 'border-rose-300 bg-rose-50 text-rose-950',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  {callAlert.kind === 'CALLED' ? (
                    <Megaphone className="h-7 w-7 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : callAlert.kind === 'COMPLETED' ? (
                    <CheckCircle2 className="h-6 w-6 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-6 w-6 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <p className={cn('font-bold tracking-tight', callAlert.kind === 'CALLED' ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg')}>
                      {callAlert.headline}
                      {callAlert.kind === 'CALLED' ? ` — ${token.token_code}` : ''}
                    </p>
                    <p
                      className={cn(
                        'mt-0.5 text-sm sm:text-base font-medium',
                        callAlert.kind === 'CALLED' || callAlert.kind === 'IN_SERVICE' ? 'text-white/95' : 'opacity-90',
                      )}
                    >
                      {callAlert.message}
                    </p>
                  </div>
                </div>
                {callAlert.kind === 'CALLED' && (
                  <button
                    type="button"
                    onClick={handleAcknowledgeCall}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-800 shadow-sm hover:bg-emerald-50 cursor-pointer shrink-0"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Got it — heading over
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Honest offline notice — never claim live alerts delivered while offline */}
          {isOffline && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs sm:text-sm text-amber-950"
            >
              <WifiOff className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                You are offline. Live call alerts are paused — reconnect or tap <strong>Refresh</strong> to check your turn.
              </span>
            </div>
          )}

          {/* Compact utility row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink-600 truncate">
                {token.establishment_name} · {token.department_name}
              </p>
              <p className="text-sm font-semibold text-ink-900 truncate">{token.service_name}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <ConnectionStatusBadge state={connectionState} />
              <Button variant="secondary" size="sm" onClick={copyPrivateLink} aria-label="Copy private link">
                {copied ? <Check className="h-4 w-4 text-emerald-700" /> : <Copy className="h-4 w-4" />}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => fetchToken({ silent: true })}
                disabled={refreshing}
                aria-label="Refresh queue status"
              >
                <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
              </Button>
            </div>
          </div>

          {/* Inline action feedback */}
          {feedback && (
            <div
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={cn(
                'flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm',
                feedback.kind === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900',
              )}
            >
              <span>{feedback.message}</span>
              <button
                type="button"
                aria-label="Dismiss message"
                onClick={() => setFeedback(null)}
                className="rounded p-0.5 hover:bg-black/5 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* 2. PRIMARY HERO CARD — Token, Status, Key Metrics, Progress & Action */}
          <Card className="border-line-strong/80 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                  Your Token
                </p>
                <h1 className="mt-0.5 text-5xl sm:text-6xl font-bold tracking-tight text-ink-900 tabular-nums leading-none">
                  {token.token_code}
                </h1>
                {token.customer_name && (
                  <p className="mt-1.5 text-xs text-ink-600">{token.customer_name}</p>
                )}
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <StatusBadge status={token.status} className="text-sm px-3 py-1" />
                {token.priority_level !== 'NORMAL' && <PriorityBadge level={token.priority_level} />}
              </div>
            </div>

            {/* 3 Primary Queue Metrics */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-line bg-surface-muted/50 px-2.5 py-3 text-center">
                <p className="text-[11px] font-medium uppercase tracking-wide text-ink-600">Ahead</p>
                <p className="mt-1 text-2xl sm:text-3xl font-bold text-ink-900 tabular-nums leading-none">
                  {token.tokens_ahead}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-muted/50 px-2.5 py-3 text-center">
                <p className="text-[11px] font-medium uppercase tracking-wide text-ink-600">Serving</p>
                <p className="mt-1 text-sm sm:text-lg font-bold text-ink-900 tabular-nums leading-tight break-words">
                  {token.currently_serving_codes?.length
                    ? token.currently_serving_codes.slice(0, 2).join(', ')
                    : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-muted/50 px-2.5 py-3 text-center">
                <p className="text-[11px] font-medium uppercase tracking-wide text-ink-600">Counters</p>
                <p className="mt-1 text-2xl sm:text-3xl font-bold text-ink-900 tabular-nums leading-none">
                  {token.active_counters}
                </p>
              </div>
            </div>

            {/* Clear 4-Step Queue Progress Indicator */}
            {progress && (
              <div aria-label={`Queue progress: ${progress.label}`}>
                <ol className="grid grid-cols-4 gap-1.5">
                  {progress.steps.map((step) => (
                    <li key={step.label} className="flex flex-col items-center gap-1.5">
                      <span
                        className={cn(
                          'h-2 w-full rounded-full transition-colors',
                          step.completed || step.current
                            ? progress.tone === 'urgent'
                              ? 'bg-emerald-600'
                              : progress.tone === 'closed'
                                ? 'bg-rose-400'
                                : 'bg-brand-600'
                            : 'bg-line',
                        )}
                      />
                      <span
                        className={cn(
                          'text-[11px] font-medium leading-none',
                          step.current ? 'text-ink-900 font-semibold' : step.completed ? 'text-ink-700' : 'text-ink-400',
                        )}
                      >
                        {step.label}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {/* Primary Action: Scan Arrival QR or Verified Confirmation */}
            {token.status === 'CALLED' && isCallAcknowledged && (
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-950">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>
                  Called to <strong>{token.counter_label || 'the service desk'}</strong> (acknowledged).
                </span>
              </div>
            )}

            {token.status === 'ARRIVED_VERIFIED' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-950">
                <ShieldCheck className="h-5 w-5 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Arrival verified — stay nearby</p>
                  <p className="text-xs text-emerald-900/90 mt-0.5">
                    Checked in at {formatIsoTimeInTimezone(token.arrival_verified_at, timeZone)} ({timeZone}). Staff will call you shortly.
                  </p>
                </div>
              </div>
            )}

            {canVerifyArrival && (
              <Button
                size="lg"
                className="w-full"
                onClick={() => setShowArrivalScanner((open) => !open)}
                aria-expanded={showArrivalScanner}
              >
                <QrCode className="h-5 w-5" aria-hidden="true" />
                {showArrivalScanner ? 'Hide arrival scanner' : "I'm back — Scan Arrival QR"}
              </Button>
            )}

            {/* Optional Audio, Vibration & Browser Notification Controls */}
            {isActiveQueue && (
              <div className="space-y-2.5 pt-3 border-t border-line text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 font-medium',
                      audioStatus.state === 'enabled' && alertsEnabled && 'text-emerald-800',
                      audioStatus.state === 'blocked' && 'text-amber-800',
                      audioStatus.state === 'error' && 'text-rose-800',
                      (audioStatus.state === 'idle' || audioStatus.state === 'unsupported') && 'text-ink-600',
                    )}
                    role="status"
                  >
                    {audioStatus.state === 'enabled' && alertsEnabled ? (
                      <BellRing className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    ) : audioStatus.state === 'blocked' || audioStatus.state === 'error' || audioStatus.state === 'unsupported' ? (
                      <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-4 w-4 shrink-0 text-ink-500" aria-hidden="true" />
                    )}
                    {audioStatus.state === 'enabled' && alertsEnabled
                      ? notifPermission === 'granted'
                        ? 'Sound (3× chime), vibration & notifications ON'
                        : 'Sound (3× chime) & vibration ON (keep tab open)'
                      : audioStatus.state === 'blocked'
                        ? audioStatus.error || 'Audio paused — tap Test sound to enable'
                        : audioStatus.state === 'error'
                          ? audioStatus.error || 'Audio playback error'
                          : audioStatus.state === 'unsupported'
                            ? 'Audio not supported in this browser (visual alert active)'
                            : 'Get a 3× two-tone chime & vibration when called'}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={handleTestSound}
                      disabled={testingSound}
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {testingSound ? 'Playing…' : 'Test sound'}
                    </Button>
                    {(!alertsEnabled || audioStatus.state === 'blocked' || audioStatus.state === 'error') && (
                      <Button size="sm" variant="subtle" onClick={enableTurnAlerts}>
                        {audioStatus.state === 'blocked' || audioStatus.state === 'error'
                          ? 'Re-enable audio'
                          : 'Enable alerts'}
                      </Button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-ink-500">
                  Respects your device volume and silent switch. Calls alert once per call while online.
                </p>
              </div>
            )}
          </Card>

          {/* Inline Arrival QR Scanner */}
          {showArrivalScanner && canVerifyArrival && (
            <QrScanner
              expectedTitle="Scan Arrival Verification QR (Step 2)"
              helperText="Scan the separate Arrival Verification QR at the desk. Entrance registration codes are rejected."
              manualPlaceholder="Paste arrival QR code or link (arr_...)"
              onScan={handleArrivalScan}
              busy={verifying}
            />
          )}

          {/* 3. COMPACT ESTIMATED RETURN WINDOW (Secondary Hierarchy) */}
          {isActiveQueue && token.status !== 'CALLED' && token.status !== 'IN_SERVICE' && (
            <Card className="bg-surface-muted/35">
              {startLabel && endLabel ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-600">
                      <Clock className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                      Estimated return window ({timeZone})
                    </p>
                    <p className="mt-1 text-lg sm:text-xl font-bold text-ink-900 tabular-nums">
                      {startLabel} – {endLabel}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-500">
                      Estimate only — times may shift with live queue conditions.
                    </p>
                  </div>
                  {departure.status === 'NOW' ? (
                    <span className="inline-flex items-center rounded-xl bg-amber-600 px-3.5 py-2 text-xs sm:text-sm font-bold tracking-wide text-white">
                      HEAD BACK NOW
                    </span>
                  ) : departure.status === 'LATER' ? (
                    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-right">
                      <p className="text-[11px] text-ink-500">Suggested departure</p>
                      <p className="text-sm font-semibold text-ink-900 tabular-nums">
                        {departure.formattedTime}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-amber-900">{token.prediction_note}</p>
              )}
            </Card>
          )}

          {/* 4. COMPACT OPTIONAL TRAVEL-TIME PREFERENCE (Near Bottom) */}
          {canVerifyArrival && (
            <details className="group rounded-2xl border border-line bg-surface px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-ink-800">
                <span className="inline-flex items-center gap-2">
                  <Navigation className="h-4 w-4 text-ink-500" aria-hidden="true" />
                  Travel-time preference (optional)
                  <span className="text-xs font-normal text-ink-500">
                    · {token.travel_time_buffer_minutes > 0 ? `${token.travel_time_buffer_minutes} min` : 'Nearby'}
                  </span>
                </span>
                <ChevronDown className="h-4 w-4 text-ink-500 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="mt-3 pt-3 border-t border-line">
                <p className="text-xs text-ink-600 mb-2.5">
                  Adjusts only your leave-by reminder — <strong>never changes your queue position</strong>.
                </p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Travel-time preference">
                  {BUFFER_OPTIONS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      disabled={savingBuffer}
                      onClick={() => handleBufferUpdate(mins)}
                      aria-pressed={token.travel_time_buffer_minutes === mins}
                      className={cn(
                        'min-h-9 rounded-lg border px-3 py-1 text-xs font-medium tabular-nums cursor-pointer transition-colors disabled:opacity-60',
                        token.travel_time_buffer_minutes === mins
                          ? 'border-brand-600 bg-brand-600 text-white'
                          : 'border-line bg-surface text-ink-700 hover:bg-surface-muted',
                      )}
                    >
                      {mins === 0 ? 'Nearby' : `${mins} min`}
                    </button>
                  ))}
                </div>
              </div>
            </details>
          )}

          {/* 5. COMPACT RECENT UPDATES */}
          <Card>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-sm font-semibold text-ink-900">Recent Updates</h2>
              <span className="text-[11px] text-ink-500">{timeZone}</span>
            </div>
            {(!token.notifications || token.notifications.length === 0) ? (
              <p className="text-xs text-ink-600">No updates yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {token.notifications.slice(0, 6).map((note) => (
                  <li key={note.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-start gap-2 min-w-0">
                      <Bell className="h-3.5 w-3.5 mt-1 shrink-0 text-brand-600" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink-900">{note.title}</p>
                        <p className="text-xs text-ink-600 leading-snug">{note.message}</p>
                      </div>
                    </div>
                    <span className="text-[11px] text-ink-500 tabular-nums shrink-0">
                      {formatIsoTimeInTimezone(note.created_at, timeZone)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <p className="text-[11px] text-center text-ink-500 pb-2">
            Keep this link private — it identifies your active token.
          </p>
        </div>
      )}
    </DashboardLayout>
  );
}
