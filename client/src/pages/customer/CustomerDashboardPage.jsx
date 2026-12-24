import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  QrCode,
  ArrowRight,
  Clock,
  ShieldCheck,
  Layers,
  Ticket,
  Footprints,
  HelpCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DemoNoticeBanner } from '../../components/common/DemoNoticeBanner';
import { ReturnWindowDisplay } from '../../components/common/ReturnWindowDisplay';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { DEMO_CUSTOMER_TOKEN, DEMO_CUSTOMER_SERVICES } from '../../services/demoData';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function CustomerDashboardPage() {
  useDocumentTitle('My Queue');
  const [showQrHelp, setShowQrHelp] = useState(false);

  return (
    <DashboardLayout role="customer">
      <DemoNoticeBanner compact className="mb-5" />

      <PageHeader
        eyebrow="My Visit"
        title="Your digital token"
        description="You do not need to wait inside the lobby. Check your estimated return window below and come back when it is close."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Hero Token & Estimated Return Window — mobile-first priority */}
        <Card className="lg:col-span-7 border-line-strong/70">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-5 border-b border-line">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">
                Your Token Number
              </p>
              <p className="mt-1 text-5xl sm:text-6xl font-bold tracking-tight text-ink-900 tabular-nums leading-none">
                {DEMO_CUSTOMER_TOKEN.tokenCode}
              </p>
              <p className="mt-2 text-sm font-medium text-ink-700">
                {DEMO_CUSTOMER_TOKEN.establishmentName}
              </p>
              <p className="text-sm text-ink-600">{DEMO_CUSTOMER_TOKEN.serviceName}</p>
            </div>
            <StatusBadge status={DEMO_CUSTOMER_TOKEN.status} className="text-sm px-3 py-1.5" />
          </div>

          <ReturnWindowDisplay
            className="mt-5"
            tone="highlight"
            size="prominent"
            startLabel={DEMO_CUSTOMER_TOKEN.estimatedWindowStart}
            endLabel={DEMO_CUSTOMER_TOKEN.estimatedWindowEnd}
            travelTimeBufferMinutes={DEMO_CUSTOMER_TOKEN.travelTimeBufferMinutes}
            recommendedPromptAt={DEMO_CUSTOMER_TOKEN.recommendedPromptAt}
          />

          {/* Big, calm numbers for quick glance */}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-line bg-surface-muted/50 px-4 py-3">
              <p className="text-xs font-medium text-ink-600">People ahead (sample)</p>
              <p className="mt-1 text-2xl font-semibold text-ink-900 tabular-nums">
                {DEMO_CUSTOMER_TOKEN.tokensAhead}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface-muted/50 px-4 py-3">
              <p className="text-xs font-medium text-ink-600">Now serving (sample)</p>
              <p className="mt-1 text-lg sm:text-xl font-semibold text-ink-900 tabular-nums">
                {DEMO_CUSTOMER_TOKEN.currentlyServingCodes.join(', ')}
              </p>
            </div>
          </div>

          {/* Primary actions — tall, comfortable touch targets */}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Button as={Link} to="/customer/track" size="lg" className="w-full sm:w-auto">
              <Clock className="h-5 w-5" aria-hidden="true" />
              Track my progress
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              as={Link}
              to="/customer/token"
              variant="secondary"
              size="lg"
              className="w-full sm:w-auto"
            >
              <Ticket className="h-5 w-5" aria-hidden="true" />
              View full ticket
            </Button>
          </div>
        </Card>

        {/* Plain-language guidance for elderly & less technical visitors */}
        <div className="space-y-5 lg:col-span-5">
          <Card>
            <CardHeader
              title="What to do next"
              subtitle="Three simple steps for a calm visit."
            />
            <ol className="space-y-4 text-sm sm:text-base text-ink-700 leading-relaxed">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 text-xs font-bold tabular-nums">
                  1
                </span>
                <div>
                  <p className="font-semibold text-ink-900">Step out if you like</p>
                  <p className="text-sm text-ink-600">
                    Your place stays saved while you wait somewhere comfortable.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 text-xs font-bold tabular-nums">
                  2
                </span>
                <div>
                  <p className="font-semibold text-ink-900">
                    Head back around {DEMO_CUSTOMER_TOKEN.recommendedPromptAt}
                  </p>
                  <p className="text-sm text-ink-600">
                    This leaves {DEMO_CUSTOMER_TOKEN.travelTimeBufferMinutes} minutes for your
                    trip back before your estimated window.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold tabular-nums">
                  3
                </span>
                <div>
                  <p className="font-semibold text-ink-900">Check in at the desk</p>
                  <p className="text-sm text-ink-600">
                    When you arrive, scan the <strong>Arrival QR</strong> (Step 2) so staff knows
                    you are here.
                  </p>
                </div>
              </li>
            </ol>

            {/* Expandable plain-language help */}
            <div className="mt-5 pt-4 border-t border-line">
              <button
                type="button"
                onClick={() => setShowQrHelp((prev) => !prev)}
                aria-expanded={showQrHelp}
                className="flex w-full min-h-11 items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <span className="inline-flex items-center gap-2">
                  <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Need help with the two QR codes?
                </span>
                {showQrHelp ? (
                  <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
              </button>

              {showQrHelp && (
                <div className="mt-3 space-y-2.5 rounded-xl border border-line bg-surface-muted/60 p-3.5 text-sm text-ink-700">
                  <p className="flex items-start gap-2">
                    <QrCode className="h-4 w-4 mt-1 shrink-0 text-brand-700" aria-hidden="true" />
                    <span>
                      <strong>Entrance QR (Step 1):</strong> Used once when you first arrive to get
                      a token.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <ShieldCheck
                      className="h-4 w-4 mt-1 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                    <span>
                      <strong>Arrival QR (Step 2):</strong> Used when you return to confirm you are
                      back on-site. Camera scanning connects in Phases 4 &amp; 7.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <Footprints className="h-4 w-4 mt-1 shrink-0 text-ink-500" aria-hidden="true" />
                    <span>
                      No smartphone or low battery? A staff member at the desk can check you in
                      directly.
                    </span>
                  </p>
                </div>
              )}
            </div>
          </Card>

          <EmptyState
            icon={Layers}
            title="Past visits will appear here"
            description="Completed token history is not connected yet — persistence arrives in Phase 3."
          />
        </div>
      </div>

      {/* Services overview */}
      <section className="mt-8">
        <Card>
          <CardHeader
            title="Available Services (Sample)"
            subtitle="Wait times are always shown as estimated ranges, never exact guarantees."
          />
          <div className="divide-y divide-line">
            {DEMO_CUSTOMER_SERVICES.map((service) => (
              <div
                key={service.id}
                className="flex flex-col gap-2.5 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink-500">{service.department}</p>
                  <p className="text-sm sm:text-base font-semibold text-ink-900">{service.name}</p>
                  <p className="mt-0.5 text-xs sm:text-sm text-ink-600 tabular-nums">
                    {service.waitingCount} waiting · {service.activeCounters} active counter
                    {service.activeCounters === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <span className="text-xs font-medium text-ink-700 bg-surface-muted border border-line rounded-full px-3 py-1 tabular-nums">
                    {service.estimatedRange}
                  </span>
                  <StatusBadge status={service.status} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </section>
    </DashboardLayout>
  );
}
