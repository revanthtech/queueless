import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Users, ShieldCheck, AlertTriangle, Radio, Lock, LogOut } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DemoNoticeBanner } from '../../components/common/DemoNoticeBanner';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import { StatusBadge, PriorityBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { DEMO_COUNTERS, DEMO_STAFF_QUEUE } from '../../services/demoData';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const PRIORITY_RANK = { EMERGENCY: 0, PRIORITY: 1, NORMAL: 2 };

export function StaffDashboardPage() {
  useDocumentTitle('Staff Overview');
  const { user, logout } = useAuth();
  const isStaff = user && (user.role === 'STAFF' || user.role === 'ADMIN');

  const [liveData, setLiveData] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadLive = useCallback(async () => {
    if (!isStaff) return;
    setLoading(true);
    try {
      const res = await apiClient.getStaffServices();
      setLiveData(res.data);
    } catch {
      setLiveData(null);
    } finally {
      setLoading(false);
    }
  }, [isStaff]);

  useEffect(() => {
    loadLive();
  }, [loadLive]);

  async function handleToggleCounter(counter, status) {
    try {
      await apiClient.updateCounterStatus(counter.id, status);
      await loadLive();
    } catch {
      // Errors handled inside queue management view
    }
  }

  // Live view when signed in
  if (isStaff) {
    const services = liveData?.services || [];
    const counters = liveData?.counters || [];
    const totalWaiting = services.reduce((s, x) => s + (x.waiting_count || 0), 0);
    const totalVerified = services.reduce((s, x) => s + (x.verified_count || 0), 0);
    const totalAbsent = services.reduce((s, x) => s + (x.absent_count || 0), 0);
    const activeCounters = counters.filter((c) => c.status === 'ACTIVE').length;

    return (
      <DashboardLayout role="staff">
        <PageHeader
          eyebrow={user.establishment_name}
          title="Counter & queue overview"
          description={`Signed in as ${user.full_name} (${user.role}). Live server data.`}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button as={Link} to="/staff/queue">
                Open queue management
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button variant="secondary" size="sm" onClick={logout}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </Button>
            </div>
          }
        />

        {loading && !liveData ? (
          <LoadingState label="Loading live counters and services…" />
        ) : (
          <>
            <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
              <StatCard label="Active Counters" value={String(activeCounters)} note={`Of ${counters.length} total`} icon={Radio} />
              <StatCard label="Waiting Tokens" value={String(totalWaiting)} note="Across services" icon={Users} />
              <StatCard label="Verified Arrivals" value={String(totalVerified)} note="On-site via QR/staff" icon={ShieldCheck} />
              <StatCard label="Absent / Grace" value={String(totalAbsent)} note="Needs review" icon={AlertTriangle} />
            </div>

            <div className="grid gap-6 lg:grid-cols-12 items-start">
              <Card className="lg:col-span-5 min-w-0">
                <CardHeader title="Counters" subtitle="Toggle status to update customer return windows." />
                {counters.length === 0 ? (
                  <EmptyState title="No counters configured" description="Ask an Admin to add counters for your services." />
                ) : (
                  <div className="space-y-3">
                    {counters.map((counter) => (
                      <div key={counter.id} className="rounded-xl border border-line bg-surface-muted/40 p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-ink-900 truncate">{counter.label}</p>
                            <p className="text-xs text-ink-600 truncate">
                              {counter.assigned_user_name || 'Unassigned'} · Token {counter.current_token_code || '—'}
                            </p>
                          </div>
                          <StatusBadge status={counter.status} />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {['ACTIVE', 'PAUSED', 'CLOSED'].map((st) => (
                            <Button
                              key={st}
                              size="sm"
                              variant={counter.status === st ? 'primary' : 'secondary'}
                              onClick={() => handleToggleCounter(counter, st)}
                            >
                              {st}
                            </Button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="lg:col-span-7 min-w-0">
                <CardHeader title="Services" subtitle="Select Queue Management to call and process tokens." />
                {services.length === 0 ? (
                  <EmptyState title="No active services" description="Ask an Admin to create departments and services." />
                ) : (
                  <div className="divide-y divide-line">
                    {services.map((svc) => (
                      <div key={svc.id} className="flex flex-col gap-2 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-xs font-medium text-ink-500">{svc.department_name}</p>
                          <p className="text-sm font-semibold text-ink-900">{svc.name}</p>
                          <p className="text-xs text-ink-600 tabular-nums">
                            {svc.waiting_count} waiting · {svc.verified_count} verified · {svc.active_counters} active counters
                          </p>
                        </div>
                        <Button as={Link} to={`/staff/queue?service=${svc.id}`} variant="subtle" size="sm">
                          Open queue
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </>
        )}
      </DashboardLayout>
    );
  }

  // Preserved Phase 2 demo preview when signed out
  const verifiedArrivals = DEMO_STAFF_QUEUE.filter((t) => t.status === 'ARRIVED_VERIFIED').sort(
    (a, b) => (PRIORITY_RANK[a.priorityLevel] ?? 9) - (PRIORITY_RANK[b.priorityLevel] ?? 9),
  );
  const activeNow = DEMO_STAFF_QUEUE.filter((t) => t.status === 'IN_SERVICE' || t.status === 'CALLED');

  return (
    <DashboardLayout role="staff">
      <DemoNoticeBanner compact className="mb-5" />
      <PageHeader
        eyebrow="Staff Operations"
        title="Counter & queue overview"
        description="Preview layout shown. Sign in for live queue operations and real-time counter controls."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button as={Link} to="/login">
              <Lock className="h-4 w-4" aria-hidden="true" />
              Sign in for live mode
            </Button>
            <Button as={Link} to="/staff/queue" variant="secondary">
              Preview queue
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
        <StatCard label="Active Counters" value="2" note="Of 3 sample desks" icon={Radio} />
        <StatCard label="Tokens in Queue" value={String(DEMO_STAFF_QUEUE.length)} note="General Medicine" icon={Users} />
        <StatCard label="Verified Arrivals" value={String(verifiedArrivals.length)} note="On-site via 2nd QR" icon={ShieldCheck} />
        <StatCard label="Absent / Grace" value="1" note="Needs staff review" icon={AlertTriangle} />
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <Card className="lg:col-span-5 min-w-0">
          <CardHeader title="Assigned Counters (Sample)" />
          <div className="space-y-3">
            {DEMO_COUNTERS.map((c) => (
              <div key={c.id} className="flex flex-col gap-2 rounded-xl border border-line bg-surface-muted/40 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink-900 truncate">{c.label}</p>
                  <p className="text-xs text-ink-600 truncate">{c.operator}</p>
                </div>
                <StatusBadge status={c.status} />
              </div>
            ))}
          </div>
        </Card>

        <div className="lg:col-span-7 space-y-6 min-w-0">
          <Card className="min-w-0">
            <CardHeader title="Next Verified Arrivals (Sample)" subtitle="Sorted by priority: Emergency → Priority → Standard." />
            <div className="divide-y divide-line">
              {verifiedArrivals.map((t) => (
                <div key={t.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className="text-base font-semibold text-ink-900 tabular-nums mr-3">{t.tokenCode}</span>
                    <span className="text-xs text-ink-500">Visitor {t.initials}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <PriorityBadge level={t.priorityLevel} />
                    <StatusBadge status={t.status} />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="min-w-0">
            <CardHeader title="Currently Called / In Service" />
            <div className="grid gap-3 sm:grid-cols-2">
              {activeNow.map((t) => (
                <div key={t.id} className="rounded-xl border border-line bg-surface-muted/40 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink-900 tabular-nums">{t.tokenCode}</span>
                    <StatusBadge status={t.status} />
                  </div>
                  <p className="mt-1.5 text-xs text-ink-600">Visitor {t.initials} · {t.counter}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
}
