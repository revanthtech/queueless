import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Circle,
  Clock,
  QrCode,
  WifiOff,
  Ticket,
  Navigation,
  ShieldCheck,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DemoNoticeBanner } from '../../components/common/DemoNoticeBanner';
import { ReturnWindowDisplay } from '../../components/common/ReturnWindowDisplay';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { DEMO_CUSTOMER_TOKEN } from '../../services/demoData';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { formatMinutesAsTime, cn } from '../../utils/formatters';

const BUFFER_OPTIONS = [5, 10, 15, 20, 30];

export function QueueTrackingPage() {
  useDocumentTitle('Track Progress');
  const [previewBufferMinutes, setPreviewBufferMinutes] = useState(
    DEMO_CUSTOMER_TOKEN.travelTimeBufferMinutes,
  );
  const [showVerifyNote, setShowVerifyNote] = useState(false);

  const previewPromptAt = formatMinutesAsTime(
    DEMO_CUSTOMER_TOKEN.estimatedWindowStartMinutes - previewBufferMinutes,
  );

  return (
    <DashboardLayout role="customer">
      <DemoNoticeBanner compact className="mb-5" />

      <PageHeader
        eyebrow="Track Progress"
        title={`Token ${DEMO_CUSTOMER_TOKEN.tokenCode}`}
        description={`${DEMO_CUSTOMER_TOKEN.establishmentName} · ${DEMO_CUSTOMER_TOKEN.serviceName}`}
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-xs font-medium text-ink-700">
            <WifiOff className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
            Live updates connect in Phase 5
          </span>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Primary tracking card */}
        <div className="space-y-6 lg:col-span-7">
          <Card className="border-line-strong/70">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line">
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-4xl sm:text-5xl font-bold tracking-tight text-ink-900 tabular-nums leading-none">
                  {DEMO_CUSTOMER_TOKEN.tokenCode}
                </p>
                <StatusBadge status={DEMO_CUSTOMER_TOKEN.status} className="text-sm px-3 py-1.5" />
              </div>
              <p className="text-xs text-ink-500">{DEMO_CUSTOMER_TOKEN.lastUpdatedLabel}</p>
            </div>

            <ReturnWindowDisplay
              className="mt-5"
              tone="highlight"
              size="prominent"
              startLabel={DEMO_CUSTOMER_TOKEN.estimatedWindowStart}
              endLabel={DEMO_CUSTOMER_TOKEN.estimatedWindowEnd}
              travelTimeBufferMinutes={previewBufferMinutes}
              recommendedPromptAt={previewPromptAt}
            />

            {/* Simple local-only travel buffer preview control */}
            <div className="mt-4 rounded-xl border border-line bg-canvas/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-900">
                  <Navigation className="h-4 w-4 text-brand-600" aria-hidden="true" />
                  How long is your trip back?
                </p>
                <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
                  Local preview · Not saved
                </span>
              </div>
              <div
                className="flex flex-wrap gap-2"
                role="group"
                aria-label="Preview travel-time buffer in minutes"
              >
                {BUFFER_OPTIONS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setPreviewBufferMinutes(mins)}
                    aria-pressed={previewBufferMinutes === mins}
                    className={cn(
                      'min-h-11 min-w-16 rounded-xl border px-3 py-2 text-sm font-medium tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                      previewBufferMinutes === mins
                        ? 'border-brand-600 bg-brand-600 text-white'
                        : 'border-line bg-surface text-ink-700 hover:bg-surface-muted',
                    )}
                  >
                    {mins} min
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-600 leading-relaxed">
                This adjusts only your reminder cue — it does not change your place in the queue.
              </p>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-xl border border-line bg-surface-muted/50 p-3 text-center">
                <p className="text-[11px] font-medium uppercase tracking-wide text-ink-600">
                  Ahead
                </p>
                <p className="mt-1 text-xl sm:text-2xl font-semibold text-ink-900 tabular-nums">
                  {DEMO_CUSTOMER_TOKEN.tokensAhead}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-muted/50 p-3 text-center">
                <p className="text-[11px] font-medium uppercase tracking-wide text-ink-600">
                  Serving
                </p>
                <p className="mt-1 text-xs sm:text-base font-semibold text-ink-900 tabular-nums leading-tight break-words">
                  {DEMO_CUSTOMER_TOKEN.currentlyServingCodes.join(', ')}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-muted/50 p-3 text-center">
                <p className="text-[11px] font-medium uppercase tracking-wide text-ink-600">
                  Counters
                </p>
                <p className="mt-1 text-xl sm:text-2xl font-semibold text-ink-900 tabular-nums">
                  {DEMO_CUSTOMER_TOKEN.activeCounters}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Button
                size="lg"
                className="w-full sm:w-auto"
                onClick={() => setShowVerifyNote((open) => !open)}
                aria-expanded={showVerifyNote}
              >
                <QrCode className="h-5 w-5" aria-hidden="true" />
                I&apos;m back — Verify Arrival
              </Button>
              <Button
                as={Link}
                to="/customer/token"
                variant="secondary"
                size="lg"
                className="w-full sm:w-auto"
              >
                <Ticket className="h-5 w-5" aria-hidden="true" />
                Token details
              </Button>
            </div>

            {showVerifyNote && (
              <div
                role="status"
                className="mt-4 rounded-xl border border-brand-200 bg-brand-50/70 p-4 text-sm text-ink-800"
              >
                <p className="font-semibold text-brand-800 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Arrival QR scanner activates in Phase 7
                </p>
                <p className="mt-1 text-sm text-ink-700 leading-relaxed">
                  When connected, tapping this button opens your phone camera to scan the{' '}
                  <strong>Arrival Verification QR</strong> at the check-in desk. It is separate from
                  the entrance registration QR.
                </p>
              </div>
            )}
          </Card>

          {/* Progress timeline */}
          <Card>
            <CardHeader
              title="Your Queue Steps"
              subtitle="Simple step-by-step progress (static preview sample)."
            />
            <ol className="space-y-4">
              {DEMO_CUSTOMER_TOKEN.timeline.map((step) => {
                const isDone = step.state === 'done';
                const isCurrent = step.state === 'current';
                return (
                  <li key={step.id} className="flex items-start gap-3">
                    <span
                      className={cn(
                        'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                        isDone && 'bg-emerald-50 text-emerald-700',
                        isCurrent && 'bg-brand-50 text-brand-700 ring-2 ring-brand-200',
                        !isDone && !isCurrent && 'bg-surface-muted text-ink-400',
                      )}
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      ) : isCurrent ? (
                        <Clock className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </span>
                    <div>
                      <p
                        className={cn(
                          'text-sm sm:text-base font-medium',
                          isCurrent ? 'text-brand-800' : isDone ? 'text-ink-900' : 'text-ink-500',
                        )}
                      >
                        {step.label}
                        {isCurrent && (
                          <span className="ml-2 text-xs font-semibold text-brand-700">
                            · Current step
                          </span>
                        )}
                      </p>
                      <p className="text-xs sm:text-sm text-ink-600 mt-0.5">{step.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>

        {/* Alerts sidebar */}
        <div className="lg:col-span-5 space-y-5">
          <Card>
            <CardHeader
              title="Messages & Delay Updates"
              subtitle="Important timing changes will appear here automatically."
            />
            <div className="space-y-3">
              {DEMO_CUSTOMER_TOKEN.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className={cn(
                    'rounded-xl border p-4',
                    alert.type === 'delay'
                      ? 'border-amber-200 bg-amber-50/75'
                      : 'border-brand-200 bg-brand-50/55',
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <Bell
                      className={cn(
                        'h-4 w-4 mt-1 shrink-0',
                        alert.type === 'delay' ? 'text-amber-700' : 'text-brand-700',
                      )}
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm sm:text-base font-semibold text-ink-900">
                        {alert.title}
                      </p>
                      <p className="mt-1 text-sm text-ink-700 leading-relaxed">{alert.message}</p>
                      <p className="mt-2 text-xs font-medium text-ink-500">{alert.time}</p>
                    </div>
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
