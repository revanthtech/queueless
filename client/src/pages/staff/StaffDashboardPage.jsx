import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Users,
  ShieldCheck,
  AlertTriangle,
  Megaphone,
  Radio,
  UserCheck,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DemoNoticeBanner } from '../../components/common/DemoNoticeBanner';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import { StatusBadge, PriorityBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { DEMO_COUNTERS, DEMO_STAFF_QUEUE } from '../../services/demoData';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const PRIORITY_RANK = {
  EMERGENCY: 0,
  PRIORITY: 1,
  NORMAL: 2,
};

export function StaffDashboardPage() {
  useDocumentTitle('Staff Overview');

  const verifiedArrivals = DEMO_STAFF_QUEUE.filter(
    (t) => t.status === 'ARRIVED_VERIFIED',
  ).sort(
    (a, b) =>
      (PRIORITY_RANK[a.priorityLevel] ?? 9) - (PRIORITY_RANK[b.priorityLevel] ?? 9),
  );

  const activeNow = DEMO_STAFF_QUEUE.filter(
    (t) => t.status === 'IN_SERVICE' || t.status === 'CALLED',
  );
  const activeCounterCount = DEMO_COUNTERS.filter((c) => c.status === 'ACTIVE').length;
  const absentCount = DEMO_STAFF_QUEUE.filter((t) => t.status === 'ABSENT').length;

  return (
    <DashboardLayout role="staff">
      <DemoNoticeBanner compact className="mb-5" />

      <PageHeader
        eyebrow="Staff Operations"
        title="Counter & queue overview"
        description="Monitor assigned counters, see currently active tokens, and review verified arrivals ready for staff calling."
        actions={
          <Button as={Link} to="/staff/queue">
            Open queue management
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        }
      />

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
        <StatCard
          label="Active Counters"
          value={String(activeCounterCount)}
          note={`Of ${DEMO_COUNTERS.length} sample desks`}
          icon={Radio}
        />
        <StatCard
          label="Tokens in Queue"
          value={String(DEMO_STAFF_QUEUE.length)}
          note="General Medicine"
          icon={Users}
        />
        <StatCard
          label="Verified Arrivals"
          value={String(verifiedArrivals.length)}
          note="On-site via 2nd QR"
          icon={ShieldCheck}
        />
        <StatCard
          label="Absent / Grace"
          value={String(absentCount)}
          note="Needs staff review"
          icon={AlertTriangle}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Assigned Counters */}
        <Card className="lg:col-span-5 min-w-0">
          <CardHeader
            title="Assigned Counters"
            subtitle="Read-only preview. Counter status toggles arrive in Phase 8."
          />
          <div className="space-y-3">
            {DEMO_COUNTERS.map((counter) => (
              <div
                key={counter.id}
                className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface-muted/40 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink-900 truncate">{counter.label}</p>
                  <p className="text-xs text-ink-600 truncate">{counter.operator}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end sm:gap-1 shrink-0">
                  <StatusBadge status={counter.status} />
                  <p className="text-xs font-medium text-ink-700 tabular-nums whitespace-nowrap">
                    Token: {counter.currentToken}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Verified Arrivals + Active Tokens */}
        <div className="lg:col-span-7 space-y-6 min-w-0">
          <Card className="min-w-0">
            <CardHeader
              title="Next Verified Arrivals (Sample)"
              subtitle="Sorted by staff-controlled priority: Emergency → Priority → Standard."
              action={
                <Button as={Link} to="/staff/queue" variant="subtle" size="sm">
                  <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                  Manage queue
                </Button>
              }
            />

            {verifiedArrivals.length === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title="No verified arrivals waiting"
                description="Customers appear here automatically after scanning the Arrival Verification QR."
              />
            ) : (
              <div className="divide-y divide-line">
                {verifiedArrivals.map((token) => (
                  <div
                    key={token.id}
                    className="flex flex-col gap-3 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="text-base font-semibold text-ink-900 tabular-nums shrink-0 w-20">
                        {token.tokenCode}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink-800 truncate">
                          Visitor {token.initials}
                        </p>
                        <p className="text-xs text-ink-500 tabular-nums">
                          Verified {token.verifiedAt} · Est. {token.windowRange}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 sm:justify-end">
                      <PriorityBadge level={token.priorityLevel} />
                      <StatusBadge status={token.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="mt-4 pt-3 border-t border-line text-xs text-ink-500">
              Calling tokens and changing priority require staff authorization and connect in Phase 8.
            </p>
          </Card>

          <Card className="min-w-0">
            <CardHeader
              title="Currently Called / In Service"
              subtitle="Live counter assignments (sample preview)."
            />
            <div className="grid gap-3 sm:grid-cols-2">
              {activeNow.map((token) => (
                <div
                  key={token.id}
                  className="rounded-xl border border-line bg-surface-muted/40 p-3.5 min-w-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-base font-semibold text-ink-900 tabular-nums">
                      <UserCheck className="h-4 w-4 text-brand-600 shrink-0" aria-hidden="true" />
                      {token.tokenCode}
                    </span>
                    <StatusBadge status={token.status} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-600">
                    <span>
                      Visitor {token.initials} · <strong className="text-ink-800">{token.counter}</strong>
                    </span>
                    <PriorityBadge level={token.priorityLevel} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
}
