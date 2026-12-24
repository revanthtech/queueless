import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Ticket,
  ShieldCheck,
  Target,
  AlertCircle,
  Building2,
  ClipboardList,
  BarChart3,
  Clock,
  TrendingUp,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DemoNoticeBanner } from '../../components/common/DemoNoticeBanner';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { DEMO_ADMIN_STATS, DEMO_PRIORITY_AUDIT } from '../../services/demoData';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const STAT_ICONS = [Ticket, ShieldCheck, Target, AlertCircle];

const PLANNED_ANALYTICS = [
  { label: 'Peak arrival hours', icon: Clock },
  { label: 'Average actual service duration', icon: TrendingUp },
  { label: 'Return-window hit rate trends', icon: Target },
  { label: 'Dual-QR verification adoption', icon: ShieldCheck },
];

export function AdminDashboardPage() {
  useDocumentTitle('Admin Overview');

  return (
    <DashboardLayout role="admin">
      <DemoNoticeBanner compact className="mb-5" />

      <PageHeader
        eyebrow="Administration & Oversight"
        title="Operations & analytics overview"
        description="Track return-window accuracy, dual-QR verification adoption, and staff priority oversight."
        actions={
          <Button as={Link} to="/admin/establishments">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            Manage establishments
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        }
      />

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
        {DEMO_ADMIN_STATS.map((stat, idx) => (
          <StatCard
            key={stat.label}
            label={stat.label}
            value={stat.value}
            note={stat.note}
            icon={STAT_ICONS[idx]}
          />
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Priority audit log preview */}
        <Card className="lg:col-span-7 min-w-0">
          <CardHeader
            title="Priority & Emergency Audit Log (Sample)"
            subtitle="Every elevation requires accountable staff authority and a logged reason."
          />
          <div className="divide-y divide-line">
            {DEMO_PRIORITY_AUDIT.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col gap-2 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-600">
                    <ClipboardList className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink-900">
                      <span className="tabular-nums">{entry.tokenCode}</span> · {entry.change}
                    </p>
                    <p className="text-xs text-ink-600 break-words">
                      Reason: <span className="font-medium">{entry.reason}</span> · By {entry.staff}
                    </p>
                  </div>
                </div>
                <span className="text-xs text-ink-500 tabular-nums shrink-0 sm:text-right">
                  {entry.time}
                </span>
              </div>
            ))}
          </div>
        </Card>

        {/* Honest Phase 8 analytics roadmap card (replaces perpetual spinner) */}
        <Card className="lg:col-span-5 min-w-0">
          <CardHeader
            title="Analytics Reports (Phase 8)"
            subtitle="Live charts connect once SQLite history data is recorded."
            action={
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
              </span>
            }
          />
          <ul className="space-y-2.5">
            {PLANNED_ANALYTICS.map(({ label, icon: Icon }) => (
              <li
                key={label}
                className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-muted/40 px-3.5 py-2.5 text-sm text-ink-700"
              >
                <Icon className="h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
                <span>{label}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-ink-500 leading-relaxed">
            No fabricated chart data is displayed in Phase 2. Reports will query server-aggregated
            metrics scoped to the signed-in admin&apos;s establishment.
          </p>
        </Card>
      </div>
    </DashboardLayout>
  );
}
