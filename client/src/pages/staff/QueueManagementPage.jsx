import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Megaphone,
  Clock,
  ShieldCheck,
  AlertCircle,
  Search,
  Lock,
  UserPlus,
  CheckCircle2,
  Play,
  RotateCcw,
  Star,
  X,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DemoNoticeBanner } from '../../components/common/DemoNoticeBanner';
import { ConnectionStatusBadge } from '../../components/common/ConnectionStatusBadge';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { StatusBadge, PriorityBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { DEMO_STAFF_QUEUE } from '../../services/demoData';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../hooks/useAuth';
import { useStaffRealtime } from '../../hooks/useStaffRealtime';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { formatIsoTimeLocal, cn } from '../../utils/formatters';

const FILTER_DEFS = [
  { id: 'ALL', label: 'All Tokens' },
  { id: 'VERIFIED', label: 'Arrival Verified' },
  { id: 'AWAY', label: 'Away / Delayed' },
  { id: 'ABSENT', label: 'Absent / Grace' },
];

function matchesFilter(item, filterId) {
  if (filterId === 'VERIFIED') return item.status === 'ARRIVED_VERIFIED';
  if (filterId === 'AWAY') return ['WAITING', 'NOTIFIED', 'DELAYED', 'REQUEUED'].includes(item.status);
  if (filterId === 'ABSENT') return item.status === 'ABSENT';
  return true;
}

const PRIORITY_REASONS = [
  { value: 'MEDICAL_EMERGENCY', label: 'Medical emergency' },
  { value: 'ACCESSIBILITY', label: 'Accessibility need' },
  { value: 'ELDERLY', label: 'Elderly assistance' },
  { value: 'URGENT_FOLLOWUP', label: 'Urgent follow-up' },
  { value: 'STAFF_CORRECTION', label: 'Staff correction' },
];

export function QueueManagementPage() {
  useDocumentTitle('Queue Management');
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const isStaff = user && (user.role === 'STAFF' || user.role === 'ADMIN');

  const [services, setServices] = useState([]);
  const [selectedServiceId, setSelectedServiceId] = useState(() => Number(searchParams.get('service')) || null);
  const [selectedCounterId, setSelectedCounterId] = useState(null);
  const [queueData, setQueueData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState(null);

  // Action modal state (manual verify, delay, priority, walk-in, cancel)
  const [modal, setModal] = useState(null);
  const [modalInput, setModalInput] = useState('');
  const [modalExtra, setModalExtra] = useState('');
  const [modalLevel, setModalLevel] = useState('PRIORITY');
  const [modalBusy, setModalBusy] = useState(false);

  const loadServices = useCallback(async () => {
    if (!isStaff) return;
    try {
      const res = await apiClient.getStaffServices();
      const list = res.data.services || [];
      setServices(list);
      setSelectedServiceId((prev) => prev || list[0]?.id || null);
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    }
  }, [isStaff]);

  const loadQueue = useCallback(async () => {
    if (!isStaff || !selectedServiceId) return;
    setLoading(true);
    try {
      const res = await apiClient.getStaffQueue(selectedServiceId);
      setQueueData(res.data);
      const counters = res.data.counters || [];
      setSelectedCounterId((prev) =>
        counters.some((c) => c.id === prev) ? prev : counters.find((c) => c.status === 'ACTIVE')?.id || counters[0]?.id || null,
      );
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [isStaff, selectedServiceId]);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const { connectionState } = useStaffRealtime({
    serviceId: selectedServiceId,
    enabled: Boolean(isStaff && selectedServiceId),
    onRefresh: loadQueue,
    onPriorityAlert: (p) => {
      setFeedback({
        kind: 'info',
        message: `Priority update: ${p.token_code} set to ${p.new_priority} (${p.reason_category}) by ${p.changed_by}.`,
      });
    },
  });

  async function runAction(actionFn, successMsg) {
    setFeedback(null);
    try {
      await actionFn();
      if (successMsg) setFeedback({ kind: 'success', message: successMsg });
      await loadQueue();
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message || 'Action failed.' });
    }
  }

  async function submitModal(e) {
    e.preventDefault();
    if (!modal || modalBusy) return;
    setModalBusy(true);
    setFeedback(null);
    try {
      if (modal.type === 'verify') {
        await apiClient.manualVerifyArrival(modal.token.public_id, modalInput.trim());
        setFeedback({ kind: 'success', message: `${modal.token.token_code} manually verified and logged.` });
      } else if (modal.type === 'delay') {
        await apiClient.postServiceDelay(selectedServiceId, {
          delay_minutes: Number(modalInput) || 0,
          delay_reason: modalExtra.trim() || null,
        });
        setFeedback({ kind: 'success', message: 'Service delay updated and waiting windows recalculated.' });
      } else if (modal.type === 'priority') {
        await apiClient.updateTokenPriority(modal.token.public_id, {
          priority_level: modalLevel,
          reason_category: modalExtra || 'MEDICAL_EMERGENCY',
          reason_note: modalInput.trim() || null,
        });
        setFeedback({ kind: 'success', message: `${modal.token.token_code} priority updated and audited.` });
      } else if (modal.type === 'walkin') {
        const res = await apiClient.createWalkIn(selectedServiceId, {
          customer_name: modalInput.trim() || undefined,
          travel_time_buffer_minutes: Number(modalExtra) || 0,
        });
        setFeedback({ kind: 'success', message: `Walk-in token ${res.data.token_code} issued.` });
      } else if (modal.type === 'cancel') {
        await apiClient.cancelTokenStaff(modal.token.public_id, modalInput.trim());
        setFeedback({ kind: 'success', message: `${modal.token.token_code} cancelled.` });
      }
      setModal(null);
      setModalInput('');
      setModalExtra('');
      await loadQueue();
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    } finally {
      setModalBusy(false);
    }
  }

  // Signed-in LIVE staff view
  if (isStaff) {
    const rawTokens = queueData?.tokens || [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = rawTokens.filter((t) => {
      if (!matchesFilter(t, activeFilter)) return false;
      if (!q) return true;
      return (
        t.token_code.toLowerCase().includes(q) ||
        (t.customer_name || '').toLowerCase().includes(q) ||
        (t.counter_label || '').toLowerCase().includes(q)
      );
    });

    return (
      <DashboardLayout role="staff">
        <PageHeader
          eyebrow={user.establishment_name}
          title={queueData?.service?.name || 'Live Queue Management'}
          description="Server-authoritative controls with immutable audit history and live Socket.IO sync."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ConnectionStatusBadge state={connectionState} />
              <Button
                variant="secondary"
                size="sm"
                disabled={!selectedServiceId}
                onClick={() => {
                  setModal({ type: 'walkin' });
                  setModalInput('');
                  setModalExtra('0');
                }}
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Walk-in
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!selectedServiceId}
                onClick={() => {
                  setModal({ type: 'delay' });
                  setModalInput(String(queueData?.service?.current_delay_minutes || 0));
                  setModalExtra(queueData?.service?.delay_reason || '');
                }}
              >
                <Clock className="h-4 w-4" aria-hidden="true" />
                Delay
              </Button>
              <Button
                size="sm"
                disabled={!selectedServiceId}
                onClick={() =>
                  runAction(
                    () => apiClient.callNext(selectedServiceId, selectedCounterId),
                    'Called next eligible token.',
                  )
                }
              >
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                Call next
              </Button>
            </div>
          }
        />

        {/* Service & counter selectors */}
        {services.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <select
              aria-label="Select service queue"
              value={selectedServiceId || ''}
              onChange={(e) => setSelectedServiceId(Number(e.target.value))}
              className="min-h-10 rounded-xl border border-line-strong bg-surface px-3 text-sm font-medium"
            >
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.department_name} — {s.name} ({s.waiting_count})
                </option>
              ))}
            </select>
            {(queueData?.counters || []).length > 0 && (
              <select
                aria-label="Select active counter"
                value={selectedCounterId || ''}
                onChange={(e) => setSelectedCounterId(Number(e.target.value) || null)}
                className="min-h-10 rounded-xl border border-line-strong bg-surface px-3 text-sm"
              >
                {queueData.counters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.status})
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {feedback && (
          <div
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            className={cn(
              'mb-5 flex items-start justify-between gap-2 rounded-xl border px-4 py-3 text-sm',
              feedback.kind === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900',
            )}
          >
            <span>{feedback.message}</span>
            <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss" className="p-0.5 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Filter & Search */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between mb-5">
          <div className="flex flex-wrap gap-2">
            {FILTER_DEFS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFilter(f.id)}
                className={cn(
                  'min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-medium cursor-pointer',
                  activeFilter === f.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-surface text-ink-700',
                )}
              >
                {f.label} ({rawTokens.filter((t) => matchesFilter(t, f.id)).length})
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search token or visitor…"
              className="min-h-10 w-full rounded-xl border border-line-strong bg-surface pl-9 pr-3 text-sm"
            />
          </div>
        </div>

        {loading && !queueData ? (
          <LoadingState label="Loading live queue…" />
        ) : filtered.length === 0 ? (
          <EmptyState title="No active tokens" description="Queue is currently empty for the selected service/filter." />
        ) : (
          <div className="space-y-3">
            {filtered.map((row) => (
              <Card key={row.public_id} padding="sm" className={row.is_overdue ? 'border-rose-300 bg-rose-50/30' : ''}>
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-bold text-ink-900 tabular-nums">{row.token_code}</span>
                      <StatusBadge status={row.status} />
                      <PriorityBadge level={row.priority_level} />
                      {row.is_overdue && (
                        <span className="rounded-full bg-rose-100 text-rose-800 border border-rose-200 px-2 py-0.5 text-[11px] font-semibold">
                          Grace overdue
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-600 tabular-nums">
                      {row.customer_name || 'Guest'} · Counter: {row.counter_label || 'Pending'} · Est. window:{' '}
                      {row.estimated_return_window_start
                        ? `${formatIsoTimeLocal(row.estimated_return_window_start)} – ${formatIsoTimeLocal(row.estimated_return_window_end)}`
                        : 'Paused / no active counter'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    {['WAITING', 'NOTIFIED', 'DELAYED', 'ABSENT', 'REQUEUED'].includes(row.status) && (
                      <>
                        <Button
                          size="sm"
                          variant="subtle"
                          onClick={() => {
                            setModal({ type: 'verify', token: row });
                            setModalInput('');
                          }}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Verify
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => runAction(() => apiClient.callSpecific(row.public_id, selectedCounterId))}
                        >
                          Call
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setModal({ type: 'priority', token: row });
                            setModalLevel(row.priority_level === 'NORMAL' ? 'PRIORITY' : 'NORMAL');
                            setModalExtra('MEDICAL_EMERGENCY');
                            setModalInput('');
                          }}
                        >
                          <Star className="h-3.5 w-3.5" />
                          Priority
                        </Button>
                      </>
                    )}
                    {row.status === 'ARRIVED_VERIFIED' && (
                      <>
                        <Button
                          size="sm"
                          onClick={() => runAction(() => apiClient.callSpecific(row.public_id, selectedCounterId))}
                        >
                          Call
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setModal({ type: 'priority', token: row });
                            setModalLevel(row.priority_level === 'NORMAL' ? 'PRIORITY' : 'NORMAL');
                            setModalExtra('MEDICAL_EMERGENCY');
                            setModalInput('');
                          }}
                        >
                          Priority
                        </Button>
                      </>
                    )}
                    {row.status === 'CALLED' && (
                      <Button size="sm" onClick={() => runAction(() => apiClient.startService(row.public_id))}>
                        <Play className="h-3.5 w-3.5" />
                        Start
                      </Button>
                    )}
                    {row.status === 'IN_SERVICE' && (
                      <Button size="sm" onClick={() => runAction(() => apiClient.completeService(row.public_id))}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Complete
                      </Button>
                    )}
                    {['WAITING', 'NOTIFIED', 'CALLED', 'DELAYED', 'ARRIVED_VERIFIED', 'REQUEUED'].includes(row.status) && (
                      <Button size="sm" variant="secondary" onClick={() => runAction(() => apiClient.markAbsent(row.public_id))}>
                        Absent
                      </Button>
                    )}
                    {row.status === 'ABSENT' && (
                      <>
                        <Button size="sm" variant="subtle" onClick={() => runAction(() => apiClient.requeueToken(row.public_id))}>
                          <RotateCcw className="h-3.5 w-3.5" />
                          Re-queue
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => runAction(() => apiClient.markMissed(row.public_id))}>
                          Missed
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setModal({ type: 'cancel', token: row });
                        setModalInput('');
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}

        {/* Lightweight accessible action modal */}
        {modal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/40 p-4" role="dialog" aria-modal="true">
            <Card className="w-full max-w-md shadow-[var(--shadow-elevated)]">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 className="text-base font-semibold text-ink-900">
                  {modal.type === 'verify' && `Manual arrival check — ${modal.token.token_code}`}
                  {modal.type === 'delay' && 'Update service delay'}
                  {modal.type === 'priority' && `Update priority — ${modal.token.token_code}`}
                  {modal.type === 'walkin' && 'Issue staff-assisted walk-in token'}
                  {modal.type === 'cancel' && `Cancel token — ${modal.token.token_code}`}
                </h2>
                <button type="button" onClick={() => setModal(null)} aria-label="Close dialog" className="p-1 cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={submitModal} className="space-y-3.5">
                {modal.type === 'verify' && (
                  <input
                    required
                    minLength={3}
                    placeholder="Reason (e.g. phone battery dead, verified at desk)"
                    value={modalInput}
                    onChange={(e) => setModalInput(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-line-strong px-3.5 text-sm"
                  />
                )}
                {modal.type === 'delay' && (
                  <>
                    <input
                      type="number"
                      min={0}
                      max={240}
                      required
                      placeholder="Delay minutes (0 clears delay)"
                      value={modalInput}
                      onChange={(e) => setModalInput(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-line-strong px-3.5 text-sm tabular-nums"
                    />
                    <input
                      placeholder="Optional customer-facing reason"
                      value={modalExtra}
                      onChange={(e) => setModalExtra(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-line-strong px-3.5 text-sm"
                    />
                  </>
                )}
                {modal.type === 'priority' && (
                  <>
                    <select
                      value={modalLevel}
                      onChange={(e) => setModalLevel(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-line-strong px-3 text-sm"
                    >
                      <option value="NORMAL">Standard (NORMAL)</option>
                      <option value="PRIORITY">Priority</option>
                      <option value="EMERGENCY">Emergency</option>
                    </select>
                    <select
                      value={modalExtra}
                      onChange={(e) => setModalExtra(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-line-strong px-3 text-sm"
                    >
                      {PRIORITY_REASONS.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder="Optional audit note"
                      value={modalInput}
                      onChange={(e) => setModalInput(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-line-strong px-3.5 text-sm"
                    />
                  </>
                )}
                {modal.type === 'walkin' && (
                  <>
                    <input
                      placeholder="Visitor name or initials (optional)"
                      value={modalInput}
                      onChange={(e) => setModalInput(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-line-strong px-3.5 text-sm"
                    />
                    <input
                      type="number"
                      min={0}
                      max={60}
                      placeholder="Travel-time buffer (minutes)"
                      value={modalExtra}
                      onChange={(e) => setModalExtra(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-line-strong px-3.5 text-sm tabular-nums"
                    />
                  </>
                )}
                {modal.type === 'cancel' && (
                  <input
                    required
                    minLength={3}
                    placeholder="Cancellation reason (required for audit)"
                    value={modalInput}
                    onChange={(e) => setModalInput(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-line-strong px-3.5 text-sm"
                  />
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="secondary" onClick={() => setModal(null)}>
                    Close
                  </Button>
                  <Button type="submit" disabled={modalBusy}>
                    {modalBusy ? 'Saving…' : 'Confirm'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}
      </DashboardLayout>
    );
  }

  // Signed-out preview mode
  const filteredDemo = DEMO_STAFF_QUEUE.filter((item) => {
    if (!matchesFilter(item, activeFilter)) return false;
    const q = searchQuery.trim().toLowerCase();
    return !q || item.tokenCode.toLowerCase().includes(q) || item.initials.toLowerCase().includes(q);
  });

  return (
    <DashboardLayout role="staff">
      <DemoNoticeBanner compact className="mb-5" />
      <PageHeader
        eyebrow="Operations Preview"
        title="General Medicine — Queue"
        description="Sign in at /login for live queue controls, manual arrival override, delays, and priority audits."
        actions={
          <Button as={Link} to="/login">
            <Lock className="h-4 w-4" aria-hidden="true" />
            Sign in for live controls
          </Button>
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between mb-5">
        <div className="flex flex-wrap gap-2">
          {FILTER_DEFS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setActiveFilter(f.id)}
              className={cn(
                'min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-medium cursor-pointer',
                activeFilter === f.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-surface text-ink-700',
              )}
            >
              {f.label} ({DEMO_STAFF_QUEUE.filter((i) => matchesFilter(i, f.id)).length})
            </button>
          ))}
        </div>
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search sample token…"
          className="min-h-10 w-full lg:w-64 rounded-xl border border-line-strong bg-surface px-3.5 text-sm"
        />
      </div>

      {filteredDemo.length === 0 ? (
        <EmptyState icon={AlertCircle} title="No sample tokens match" description="Reset your filter to view all demo tokens." />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-semibold uppercase tracking-wide text-ink-600">
                  <th className="px-4 py-3.5">Token</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Priority</th>
                  <th className="px-4 py-3.5">Est. Window</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {filteredDemo.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3.5 font-semibold text-ink-900 tabular-nums">{row.tokenCode}</td>
                    <td className="px-4 py-3.5"><StatusBadge status={row.status} /></td>
                    <td className="px-4 py-3.5"><PriorityBadge level={row.priorityLevel} /></td>
                    <td className="px-4 py-3.5 text-xs text-ink-700 tabular-nums">{row.windowRange}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </DashboardLayout>
  );
}
