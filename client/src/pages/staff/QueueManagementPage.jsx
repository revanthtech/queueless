import { useState } from 'react';
import {
  Megaphone,
  Clock,
  ShieldCheck,
  AlertCircle,
  Search,
  Info,
  X,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DemoNoticeBanner } from '../../components/common/DemoNoticeBanner';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { StatusBadge, PriorityBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { DEMO_STAFF_QUEUE } from '../../services/demoData';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { cn } from '../../utils/formatters';

function matchesFilter(item, filterId) {
  if (filterId === 'VERIFIED') return item.status === 'ARRIVED_VERIFIED';
  if (filterId === 'AWAY') return item.status === 'NOTIFIED' || item.status === 'DELAYED';
  if (filterId === 'ABSENT') return item.status === 'ABSENT';
  return true;
}

const FILTER_DEFS = [
  { id: 'ALL', label: 'All Tokens' },
  { id: 'VERIFIED', label: 'Arrival Verified' },
  { id: 'AWAY', label: 'Away / Delayed' },
  { id: 'ABSENT', label: 'Absent / Grace' },
];

export function QueueManagementPage() {
  useDocumentTitle('Queue Management');
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [placeholderNotice, setPlaceholderNotice] = useState(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredQueue = DEMO_STAFF_QUEUE.filter((item) => {
    if (!matchesFilter(item, activeFilter)) return false;
    if (!normalizedQuery) return true;
    return (
      item.tokenCode.toLowerCase().includes(normalizedQuery) ||
      item.initials.toLowerCase().includes(normalizedQuery) ||
      item.counter.toLowerCase().includes(normalizedQuery)
    );
  });

  function clearFilters() {
    setActiveFilter('ALL');
    setSearchQuery('');
  }

  return (
    <DashboardLayout role="staff">
      <DemoNoticeBanner compact className="mb-5" />

      <PageHeader
        eyebrow="Operations"
        title="General Medicine — Queue"
        description="Filter and search tokens across mobile cards or desktop table. Queue mutations remain read-only until Phase 8 connects the server."
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() =>
                setPlaceholderNotice(
                  'Post Delay is a Phase 6/8 action. Once connected, it will update affected estimated return windows and alert waiting customers.',
                )
              }
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              Post delay
            </Button>
            <Button
              onClick={() =>
                setPlaceholderNotice(
                  'Call Next is a Phase 8 server-authoritative action. It will atomically select the highest-priority eligible verified arrival.',
                )
              }
            >
              <Megaphone className="h-4 w-4" aria-hidden="true" />
              Call next
            </Button>
          </>
        }
      />

      {placeholderNotice && (
        <div
          role="status"
          className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/75 px-4 py-3 text-sm text-ink-800"
        >
          <div className="flex items-start gap-2.5">
            <Info className="h-4 w-4 mt-0.5 shrink-0 text-brand-700" aria-hidden="true" />
            <p className="leading-snug">
              <span className="font-semibold text-brand-800">Placeholder action:</span>{' '}
              {placeholderNotice}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPlaceholderNotice(null)}
            aria-label="Dismiss notice"
            className="shrink-0 rounded-lg p-1 text-ink-600 hover:bg-brand-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Search + filter bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between mb-5">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filter queue rows"
        >
          {FILTER_DEFS.map((filter) => {
            const count = DEMO_STAFF_QUEUE.filter((item) => matchesFilter(item, filter.id)).length;
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => setActiveFilter(filter.id)}
                aria-pressed={activeFilter === filter.id}
                className={cn(
                  'min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                  activeFilter === filter.id
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-line bg-surface text-ink-700 hover:bg-surface-muted',
                )}
              >
                {filter.label}{' '}
                <span
                  className={cn(
                    'ml-1 tabular-nums',
                    activeFilter === filter.id ? 'text-brand-100' : 'text-ink-400',
                  )}
                >
                  ({count})
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400"
            aria-hidden="true"
          />
          <label htmlFor="staff-queue-search" className="sr-only">
            Search token code, initials, or counter
          </label>
          <input
            id="staff-queue-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search token or counter…"
            className="min-h-10 w-full rounded-xl border border-line-strong bg-surface pl-9 pr-3 py-2 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
        </div>
      </div>

      {filteredQueue.length === 0 ? (
        <EmptyState
          icon={AlertCircle}
          title="No sample tokens match your filters"
          description="Clear the search or switch back to All Tokens to inspect the full Phase 2 preview list."
          action={
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          {/* Mobile & small tablet card view (zero horizontal overflow) */}
          <div className="space-y-3 md:hidden">
            {filteredQueue.map((row) => (
              <Card key={row.id} padding="sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-semibold text-ink-900 tabular-nums">
                      {row.tokenCode}
                    </p>
                    <p className="text-xs text-ink-600">Visitor {row.initials}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <PriorityBadge level={row.priorityLevel} />
                    <StatusBadge status={row.status} />
                  </div>
                </div>

                <dl className="mt-3 pt-3 border-t border-line grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-ink-500">Est. Window</dt>
                    <dd className="font-medium text-ink-800 tabular-nums mt-0.5">
                      {row.windowRange}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-500">Counter</dt>
                    <dd className="font-medium text-ink-800 mt-0.5">{row.counter}</dd>
                  </div>
                </dl>

                <div className="mt-2.5 text-xs">
                  {row.verifiedAt ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 tabular-nums">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Arrival verified {row.verifiedAt}
                    </span>
                  ) : (
                    <span className="text-ink-500">Arrival not verified yet</span>
                  )}
                </div>
              </Card>
            ))}
          </div>

          {/* Desktop & landscape tablet table view */}
          <Card padding="none" className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-surface-muted/60 text-xs font-semibold uppercase tracking-wide text-ink-600">
                    <th className="px-4 py-3.5 lg:px-5">Token</th>
                    <th className="px-4 py-3.5 lg:px-5">Status</th>
                    <th className="px-4 py-3.5 lg:px-5">Priority</th>
                    <th className="px-4 py-3.5 lg:px-5">Arrival Check</th>
                    <th className="px-4 py-3.5 lg:px-5">Est. Window</th>
                    <th className="px-4 py-3.5 lg:px-5">Counter</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {filteredQueue.map((row) => (
                    <tr key={row.id} className="hover:bg-canvas/70 transition-colors">
                      <td className="px-4 py-3.5 lg:px-5 whitespace-nowrap">
                        <p className="font-semibold text-ink-900 tabular-nums">{row.tokenCode}</p>
                        <p className="text-xs text-ink-500">Visitor {row.initials}</p>
                      </td>
                      <td className="px-4 py-3.5 lg:px-5">
                        <StatusBadge status={row.status} />
                      </td>
                      <td className="px-4 py-3.5 lg:px-5">
                        <PriorityBadge level={row.priorityLevel} />
                      </td>
                      <td className="px-4 py-3.5 lg:px-5 whitespace-nowrap">
                        {row.verifiedAt ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 tabular-nums">
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Verified {row.verifiedAt}
                          </span>
                        ) : (
                          <span className="text-xs text-ink-500">Not verified yet</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 lg:px-5 text-xs font-medium text-ink-700 tabular-nums whitespace-nowrap">
                        {row.windowRange}
                      </td>
                      <td className="px-4 py-3.5 lg:px-5 text-xs text-ink-600 whitespace-nowrap">
                        {row.counter}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </DashboardLayout>
  );
}
