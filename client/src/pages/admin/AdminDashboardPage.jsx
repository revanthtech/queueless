import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Ticket,
  ShieldCheck,
  Target,
  AlertCircle,
  Building2,
  ClipboardList,
  BarChart3,
  Lock,
  LogOut,
  QrCode,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../hooks/useAuth';
import { formatIsoTimeLocal } from '../../utils/formatters';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function AdminDashboardPage() {
  useDocumentTitle('Admin Overview');
  const { user, loading: authLoading, logout } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [summary, setSummary] = useState(null);
  const [peakHours, setPeakHours] = useState([]);
  const [audit, setAudit] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadAnalytics = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [sRes, pRes, aRes] = await Promise.all([
        apiClient.getAdminAnalyticsSummary(),
        apiClient.getAdminPeakHours(),
        apiClient.getAdminPriorityAudit(),
      ]);
      setSummary(sRes.data);
      setPeakHours(pRes.data || []);
      setAudit(aRes.data || []);
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (isAdmin) {
    const maxPeak = Math.max(1, ...peakHours.map((h) => h.token_count));
    return (
      <DashboardLayout role="admin">
        <PageHeader
          eyebrow={user.establishment_name}
          title="Operations & analytics overview"
          description="Live server-aggregated operational metrics scoped to your establishment."
          actions={
            <div className="flex flex-wrap gap-2">
              <Button as={Link} to="/admin/qr-codes" variant="secondary" size="sm">
                <QrCode className="h-4 w-4" aria-hidden="true" />
                QR Posters
              </Button>
              <Button as={Link} to="/admin/establishments" size="sm">
                <Building2 className="h-4 w-4" aria-hidden="true" />
                Manage venue
              </Button>
              <Button variant="secondary" size="sm" onClick={logout}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </Button>
            </div>
          }
        />

        {loading && !summary ? (
          <LoadingState label="Loading live analytics…" />
        ) : (
          <>
            <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
              <StatCard label="Tokens Issued" value={String(summary?.total_issued ?? 0)} note={`${summary?.completed_count ?? 0} completed`} icon={Ticket} />
              <StatCard
                label="Verified Before Call"
                value={summary?.verified_before_call_pct !== null && summary?.verified_before_call_pct !== undefined ? `${summary.verified_before_call_pct}%` : '—'}
                note="2nd QR arrival check"
                icon={ShieldCheck}
              />
              <StatCard
                label="Return-Window Hit Rate"
                value={summary?.return_window_hit_rate_pct !== null && summary?.return_window_hit_rate_pct !== undefined ? `${summary.return_window_hit_rate_pct}%` : '—'}
                note={summary?.average_service_minutes ? `Avg service: ${summary.average_service_minutes} min` : 'Needs completed samples'}
                icon={Target}
              />
              <StatCard
                label="Absent / Missed Rate"
                value={summary?.absent_missed_rate_pct !== null && summary?.absent_missed_rate_pct !== undefined ? `${summary.absent_missed_rate_pct}%` : '—'}
                note={`${summary?.priority_override_count ?? 0} priority overrides`}
                icon={AlertCircle}
              />
            </div>

            <div className="grid gap-6 lg:grid-cols-12 items-start">
              <Card className="lg:col-span-7 min-w-0">
                <CardHeader title="Priority & Emergency Audit Log" subtitle="Immutable oversight log of staff elevations." />
                {audit.length === 0 ? (
                  <p className="text-sm text-ink-600">No priority overrides recorded yet.</p>
                ) : (
                  <div className="divide-y divide-line">
                    {audit.map((entry) => (
                      <div key={entry.id} className="flex flex-col gap-1.5 py-3 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-2.5">
                          <ClipboardList className="h-4 w-4 mt-0.5 text-ink-500 shrink-0" />
                          <div>
                            <p className="text-sm font-semibold text-ink-900">
                              <span className="tabular-nums">{entry.token_code}</span> · {entry.previous_priority} → {entry.new_priority}
                            </p>
                            <p className="text-xs text-ink-600">
                              {entry.reason_category} · By {entry.changed_by_name}
                              {entry.reason_note ? ` · "${entry.reason_note}"` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs text-ink-500 tabular-nums shrink-0">{formatIsoTimeLocal(entry.created_at)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="lg:col-span-5 min-w-0">
                <CardHeader title="Peak Arrival Hours (UTC)" action={<BarChart3 className="h-4 w-4 text-brand-700" />} />
                {peakHours.length === 0 ? (
                  <p className="text-sm text-ink-600">No arrival volume recorded yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {peakHours.map((bucket) => (
                      <div key={bucket.hour_utc} className="flex items-center gap-3 text-xs">
                        <span className="w-12 font-medium text-ink-700 tabular-nums">{bucket.hour_utc}:00</span>
                        <div className="flex-1 h-3 rounded-full bg-surface-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-brand-600"
                            style={{ width: `${Math.max(8, (bucket.token_count / maxPeak) * 100)}%` }}
                          />
                        </div>
                        <span className="w-8 text-right font-semibold text-ink-900 tabular-nums">{bucket.token_count}</span>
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
    <DashboardLayout role="admin">
      <PageHeader
        eyebrow="Administration & Oversight"
        title="Operations & analytics overview"
        description="Sign in with an Admin account to view live analytics, manage departments/services/counters, configure settings, and print QR posters."
      />
      {authLoading ? (
        <LoadingState label="Checking session…" />
      ) : (
        <EmptyState
          icon={Lock}
          title="Admin sign-in required"
          description="Operational analytics and venue administration require an authenticated Admin session."
          action={
            <Button as={Link} to="/login">
              <Lock className="h-4 w-4" aria-hidden="true" />
              Sign in as Admin
            </Button>
          }
        />
      )}
    </DashboardLayout>
  );
}
