import { useState } from 'react';
import { Building2, QrCode, Plus, Globe, Info, X } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DemoNoticeBanner } from '../../components/common/DemoNoticeBanner';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { DEMO_ESTABLISHMENTS } from '../../services/demoData';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { cn } from '../../utils/formatters';

const STATUS_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'PAUSED', label: 'Paused' },
];

export function EstablishmentManagementPage() {
  useDocumentTitle('Establishments');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showAddNotice, setShowAddNotice] = useState(false);

  const filtered = DEMO_ESTABLISHMENTS.filter((est) =>
    statusFilter === 'ALL' ? true : est.status === statusFilter,
  );

  return (
    <DashboardLayout role="admin">
      <DemoNoticeBanner compact className="mb-5" />

      <PageHeader
        eyebrow="Configuration"
        title="Establishments"
        description="Review sample locations, departments, counters, and dual-QR readiness. Create/edit forms connect in Phase 8."
        actions={
          <Button onClick={() => setShowAddNotice((prev) => !prev)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add establishment
          </Button>
        }
      />

      {showAddNotice && (
        <div
          role="status"
          className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/75 px-4 py-3 text-sm text-ink-800"
        >
          <div className="flex items-start gap-2.5">
            <Info className="h-4 w-4 mt-0.5 shrink-0 text-brand-700" aria-hidden="true" />
            <p className="leading-snug">
              <span className="font-semibold text-brand-800">Placeholder action:</span>{' '}
              Establishment creation, department setup, and rotatable dual-QR poster generation will
              connect to backend APIs in Phase 8.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddNotice(false)}
            aria-label="Dismiss notice"
            className="shrink-0 rounded-lg p-1 text-ink-600 hover:bg-brand-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        className="flex flex-wrap items-center gap-2 mb-5"
        role="group"
        aria-label="Filter establishments by status"
      >
        {STATUS_FILTERS.map((filter) => {
          const count = DEMO_ESTABLISHMENTS.filter((e) =>
            filter.id === 'ALL' ? true : e.status === filter.id,
          ).length;
          return (
            <button
              key={filter.id}
              type="button"
              onClick={() => setStatusFilter(filter.id)}
              aria-pressed={statusFilter === filter.id}
              className={cn(
                'min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                statusFilter === filter.id
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-line bg-surface text-ink-700 hover:bg-surface-muted',
              )}
            >
              {filter.label}{' '}
              <span
                className={cn(
                  'ml-1 tabular-nums',
                  statusFilter === filter.id ? 'text-brand-100' : 'text-ink-400',
                )}
              >
                ({count})
              </span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No establishments match this status"
          description="Switch back to All to view every Phase 2 sample location."
          action={
            <Button variant="secondary" size="sm" onClick={() => setStatusFilter('ALL')}>
              Show all
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((est) => (
            <Card key={est.id} className="flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Building2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <StatusBadge status={est.status} />
                </div>

                <h2 className="mt-4 text-base font-semibold text-ink-900">{est.name}</h2>
                <p className="text-xs text-ink-500 mt-0.5">{est.category}</p>

                <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-line bg-surface-muted/50 p-3 text-center">
                  <div>
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-ink-500">
                      Depts
                    </dt>
                    <dd className="text-base font-semibold text-ink-900 tabular-nums">
                      {est.departments}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-ink-500">
                      Services
                    </dt>
                    <dd className="text-base font-semibold text-ink-900 tabular-nums">
                      {est.services}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-ink-500">
                      Counters
                    </dt>
                    <dd className="text-base font-semibold text-ink-900 tabular-nums">
                      {est.counters}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-4 pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-ink-600">
                <span className="inline-flex items-center gap-1.5">
                  <QrCode className="h-3.5 w-3.5 text-brand-600 shrink-0" aria-hidden="true" />
                  {est.qrStatus}
                </span>
                <span className="inline-flex items-center gap-1 text-ink-500">
                  <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {est.timezone}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
}
