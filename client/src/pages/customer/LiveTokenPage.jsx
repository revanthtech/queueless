import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  Check,
  Copy,
  Navigation,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { ReturnWindowDisplay } from '../../components/common/ReturnWindowDisplay';
import { ConnectionStatusBadge } from '../../components/common/ConnectionStatusBadge';
import { QrScanner } from '../../components/common/QrScanner';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatusBadge, PriorityBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { LoadingState } from '../../components/ui/LoadingState';
import { apiClient } from '../../services/apiClient';
import { useTokenRealtime } from '../../hooks/useTokenRealtime';
import { formatIsoTimeLocal, cn } from '../../utils/formatters';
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

  const [showArrivalScanner, setShowArrivalScanner] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [savingBuffer, setSavingBuffer] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState(null); // { kind: 'success'|'error', message }

  useDocumentTitle(token ? `Token ${token.token_code}` : 'Your Digital Token');

  const fetchToken = useCallback(
    async ({ silent = false } = {}) => {
      if (!trackingToken) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        const res = await apiClient.getCustomerToken(trackingToken);
        setToken(res.data);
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
    [trackingToken],
  );

  useEffect(() => {
    fetchToken();
  }, [fetchToken]);

  const { connectionState } = useTokenRealtime({
    trackingToken,
    enabled: Boolean(token && !error),
    onTokenUpdated: (updated) => {
      setToken((prev) => (prev ? { ...prev, ...updated } : updated));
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
    },
    onResync: () => {
      fetchToken({ silent: true });
    },
  });

  async function handleArrivalScan(qrToken) {
    setVerifying(true);
    setVerifyFeedback(null);
    try {
      const res = await apiClient.verifyArrival(trackingToken, qrToken);
      setVerifyFeedback({ kind: 'success', message: res.data.message });
      setShowArrivalScanner(false);
      await fetchToken({ silent: true });
    } catch (err) {
      setVerifyFeedback({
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
    setVerifyFeedback(null);
    try {
      const res = await apiClient.updateTokenPreferences(trackingToken, minutes);
      setToken(res.data);
      setVerifyFeedback({
        kind: 'success',
        message:
          minutes === 0
            ? 'Travel-time buffer cleared. Your queue position was not changed.'
            : `Travel-time buffer updated to ${minutes} minutes. Your queue position was not changed.`,
      });
    } catch (err) {
      setVerifyFeedback({
        kind: 'error',
        message: err.message || 'Could not update your travel-time buffer.',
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

  const canVerifyArrival = token && VERIFIABLE_STATUSES.has(token.status);
  const startLabel = formatIsoTimeLocal(token?.estimated_return_window_start);
  const endLabel = formatIsoTimeLocal(token?.estimated_return_window_end);
  const promptLabel = formatIsoTimeLocal(token?.recommended_return_prompt_at);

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
        <>
          <PageHeader
            eyebrow="Your Digital Token"
            title={`${token.token_code} — ${token.service_name}`}
            description={`${token.establishment_name} · ${token.department_name}`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <ConnectionStatusBadge state={connectionState} />
                <Button variant="secondary" size="sm" onClick={copyPrivateLink}>
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      Link copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      Copy private link
                    </>
                  )}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => fetchToken({ silent: true })}
                  disabled={refreshing}
                >
                  <RefreshCw
                    className={cn('h-4 w-4', refreshing && 'animate-spin')}
                    aria-hidden="true"
                  />
                  Refresh
                </Button>
              </div>
            }
          />

          {verifyFeedback && (
            <div
              role={verifyFeedback.kind === 'error' ? 'alert' : 'status'}
              className={cn(
                'mb-5 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm',
                verifyFeedback.kind === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900',
              )}
            >
              <div className="flex items-start gap-2.5">
                {verifyFeedback.kind === 'success' ? (
                  <ShieldCheck className="h-4 w-4 mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-rose-700" aria-hidden="true" />
                )}
                <span>{verifyFeedback.message}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss message"
                onClick={() => setVerifyFeedback(null)}
                className="rounded-lg p-1 hover:bg-black/5 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-6">
              <Card className="border-line-strong/70">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-5 border-b border-line">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">
                      Token Number
                    </p>
                    <p className="mt-1 text-5xl sm:text-6xl font-bold tracking-tight text-ink-900 tabular-nums leading-none">
                      {token.token_code}
                    </p>
                    {token.customer_name && (
                      <p className="mt-2 text-sm text-ink-600">Visitor: {token.customer_name}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={token.status} className="text-sm px-3 py-1.5" />
                    <PriorityBadge level={token.priority_level} />
                  </div>
                </div>

                {startLabel && endLabel ? (
                  <ReturnWindowDisplay
                    className="mt-5"
                    tone="highlight"
                    size="prominent"
                    startLabel={startLabel}
                    endLabel={endLabel}
                    travelTimeBufferMinutes={token.travel_time_buffer_minutes}
                    recommendedPromptAt={promptLabel}
                  />
                ) : (
                  <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-900">
                    {token.prediction_note}
                  </div>
                )}

                {canVerifyArrival && (
                  <div className="mt-4 rounded-xl border border-line bg-canvas/70 p-4">
                    <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-900">
                      <Navigation className="h-4 w-4 text-brand-600" aria-hidden="true" />
                      Travel-time buffer
                    </p>
                    <p className="mt-0.5 text-xs text-ink-600">
                      Adjusts only when we remind you to head back — never your place in line.
                    </p>
                    <div
                      className="mt-2.5 flex flex-wrap gap-2"
                      role="group"
                      aria-label="Update travel-time buffer"
                    >
                      {BUFFER_OPTIONS.map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          disabled={savingBuffer}
                          onClick={() => handleBufferUpdate(mins)}
                          aria-pressed={token.travel_time_buffer_minutes === mins}
                          className={cn(
                            'min-h-10 rounded-xl border px-3 py-1.5 text-xs sm:text-sm font-medium tabular-nums cursor-pointer transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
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
                )}

                <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="rounded-xl border border-line bg-surface-muted/50 p-3 text-center">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-ink-600">
                      Ahead
                    </p>
                    <p className="mt-1 text-xl sm:text-2xl font-semibold text-ink-900 tabular-nums">
                      {token.tokens_ahead}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/50 p-3 text-center">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-ink-600">
                      Serving
                    </p>
                    <p className="mt-1 text-xs sm:text-base font-semibold text-ink-900 tabular-nums break-words">
                      {token.currently_serving_codes?.length
                        ? token.currently_serving_codes.join(', ')
                        : '—'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/50 p-3 text-center">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-ink-600">
                      Counters
                    </p>
                    <p className="mt-1 text-xl sm:text-2xl font-semibold text-ink-900 tabular-nums">
                      {token.active_counters}
                    </p>
                  </div>
                </div>

                <div className="mt-6">
                  {token.status === 'ARRIVED_VERIFIED' ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                      <ShieldCheck className="h-5 w-5 mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
                      <div>
                        <p className="font-semibold">Physical arrival verified</p>
                        <p className="mt-0.5 text-emerald-800">
                          Checked in at {formatIsoTimeLocal(token.arrival_verified_at)}. Please stay
                          nearby; staff will call your token when ready.
                        </p>
                      </div>
                    </div>
                  ) : canVerifyArrival ? (
                    <Button
                      size="lg"
                      className="w-full sm:w-auto"
                      onClick={() => setShowArrivalScanner((open) => !open)}
                      aria-expanded={showArrivalScanner}
                    >
                      <QrCode className="h-5 w-5" aria-hidden="true" />
                      {showArrivalScanner ? 'Hide arrival scanner' : "I'm back — Scan Arrival QR"}
                    </Button>
                  ) : null}
                </div>
              </Card>

              {showArrivalScanner && canVerifyArrival && (
                <QrScanner
                  expectedTitle="Scan Arrival Verification QR (Step 2)"
                  helperText="Scan the separate Arrival Verification QR at the check-in desk. The entrance registration QR will be rejected."
                  manualPlaceholder="Paste arrival QR code or link (arr_...)"
                  onScan={handleArrivalScan}
                  busy={verifying}
                />
              )}
            </div>

            <div className="lg:col-span-5 space-y-5">
              <Card>
                <CardHeader
                  title="Updates & Messages"
                  subtitle="Updates arrive automatically while Live. Refresh remains available anytime."
                />
                {(!token.notifications || token.notifications.length === 0) ? (
                  <p className="text-sm text-ink-600">No messages yet.</p>
                ) : (
                  <ul className="space-y-3">
                    {token.notifications.map((note) => (
                      <li
                        key={note.id}
                        className="rounded-xl border border-line bg-surface-muted/40 p-3.5"
                      >
                        <div className="flex items-start gap-2.5">
                          <Bell className="h-4 w-4 mt-0.5 shrink-0 text-brand-700" aria-hidden="true" />
                          <div>
                            <p className="text-sm font-semibold text-ink-900">{note.title}</p>
                            <p className="mt-1 text-xs sm:text-sm text-ink-700 leading-relaxed">
                              {note.message}
                            </p>
                            <p className="mt-1.5 text-[11px] text-ink-500 tabular-nums">
                              {formatIsoTimeLocal(note.created_at)}
                            </p>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <p className="text-xs text-ink-500 leading-relaxed px-1">
                Registered via: <strong className="text-ink-700">{token.registration_qr_label || 'Entrance QR'}</strong>.
                Do not share this URL publicly — it grants access to your private queue token.
              </p>
            </div>
          </div>
        </>
      )}
    </DashboardLayout>
  );
}
