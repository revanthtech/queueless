import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Users, ShieldCheck, AlertTriangle, Radio, Lock, LogOut } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function StaffDashboardPage() {
  useDocumentTitle('Staff Overview');
  const { user, loading: authLoading, logout } = useAuth();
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

  return (
    <DashboardLayout role="staff">
      <PageHeader
        eyebrow="Staff Operations"
        title="Counter & queue overview"
        description="Sign in with a Staff or Admin account to open counters, verify arrivals, and manage live queues."
      />
      {authLoading ? (
        <LoadingState label="Checking session…" />
      ) : (
        <EmptyState
          icon={Lock}
          title="Staff sign-in required"
          description="Live queue data and counter controls are restricted to authorized Staff and Admin accounts."
          action={
            <Button as={Link} to="/login">
              <Lock className="h-4 w-4" aria-hidden="true" />
              Sign in to Staff portal
            </Button>
          }
        />
      )}
    </DashboardLayout>
  );
}
