import { Link } from 'react-router-dom';
import {
  ArrowRight,
  QrCode,
  ShieldCheck,
  Clock,
  Navigation,
  Bell,
  Users,
  Building2,
  Stethoscope,
  Scissors,
  FlaskConical,
  Briefcase,
} from 'lucide-react';
import { PublicLayout } from '../../components/layout/PublicLayout';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ReturnWindowDisplay } from '../../components/common/ReturnWindowDisplay';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const JOURNEY_STEPS = [
  { label: 'Scan', detail: 'Entry QR on arrival', icon: QrCode },
  { label: 'Get Token', detail: 'Digital ticket issued', icon: Clock },
  { label: 'Leave', detail: 'Skip the crowded lobby', icon: Navigation },
  { label: 'Track', detail: 'Estimated window updates', icon: Bell },
  { label: 'Return', detail: 'Head back in your window', icon: Clock },
  { label: 'Verify', detail: 'Scan check-in desk QR', icon: ShieldCheck },
  { label: 'Get Served', detail: 'Called with confidence', icon: Users },
];

const SECTORS = [
  { label: 'Hospitals & Clinics', icon: Stethoscope },
  { label: 'Diagnostic Centres', icon: FlaskConical },
  { label: 'Salons & Studios', icon: Scissors },
  { label: 'Service Centres', icon: Briefcase },
];

const CAPABILITIES = [
  {
    icon: Clock,
    title: 'Estimated return windows, never false promises',
    description:
      'QueueLess communicates realistic time ranges derived from recent service flow and active counters — never rigid exact countdowns.',
  },
  {
    icon: ShieldCheck,
    title: 'Dual-QR physical arrival verification',
    description:
      'A separate check-in QR confirms customers have returned on-site before staff calls them, cutting wasted call-outs and lobby congestion.',
  },
  {
    icon: Navigation,
    title: 'Personal travel-time buffer',
    description:
      'Customers choose how many minutes they need to head back so return prompts arrive earlier without altering fair queue order.',
  },
  {
    icon: Users,
    title: 'Staff oversight & priority auditability',
    description:
      'Urgent or accessibility elevations remain strictly under staff authority with mandatory reason logging and transparent return-window shifts.',
  },
];

export function LandingPage() {
  useDocumentTitle('Smart Queue & Return-Time Management');

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="relative border-b border-line bg-surface bg-subtle-grid">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800">
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                Dual-QR Queue &amp; Return-Time Platform
              </p>

              <h1 className="mt-5 text-4xl sm:text-5xl font-semibold tracking-tight text-ink-900 leading-[1.1]">
                Wait outside the lobby. Return inside your window.
              </h1>

              <p className="mt-5 max-w-xl text-base sm:text-lg text-ink-600 leading-relaxed">
                QueueLess replaces crowded waiting rooms with QR-issued digital tokens, honest{' '}
                <span className="font-medium text-ink-900">estimated return windows</span>,
                travel-time buffers, and second-scan arrival verification.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button as={Link} to="/register" size="lg">
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  Scan Entry QR
                </Button>
                <Button as={Link} to="/customer" variant="secondary" size="lg">
                  Explore Customer Portal
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button as={Link} to="/how-it-works" variant="ghost" size="lg">
                  How it works
                </Button>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-ink-500">
                {SECTORS.map(({ label, icon: Icon }) => (
                  <span key={label} className="inline-flex items-center gap-1.5">
                    <Icon className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                    {label}
                  </span>
                ))}
              </div>
            </div>

            {/* Calm preview card — clearly labeled sample */}
            <div className="lg:col-span-5">
              <Card
                padding="lg"
                className="shadow-[var(--shadow-elevated)] border-line-strong/70"
              >
                <div className="flex items-center justify-between gap-2 pb-4 border-b border-line">
                  <div>
                    <p className="text-xs font-medium text-ink-500">Sample Token Preview</p>
                    <p className="text-sm font-semibold text-ink-900">Alderwood Health Clinic</p>
                  </div>
                  <StatusBadge status="NOTIFIED" />
                </div>

                <div className="mt-5 flex items-baseline justify-between gap-4">
                  <div>
                    <p className="text-xs text-ink-500">Digital Token</p>
                    <p className="text-4xl font-bold tracking-tight text-ink-900 tabular-nums">
                      OPD-014
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-ink-500">Ahead (sample)</p>
                    <p className="text-2xl font-semibold text-ink-900 tabular-nums">4</p>
                  </div>
                </div>

                <ReturnWindowDisplay
                  className="mt-5"
                  tone="highlight"
                  startLabel="11:20 AM"
                  endLabel="11:35 AM"
                  travelTimeBufferMinutes={15}
                  recommendedPromptAt="11:05 AM"
                />

                <div className="mt-4 flex items-center justify-between text-xs text-ink-500">
                  <span>Step 2: Verify arrival via desk QR</span>
                  <span className="font-medium text-ink-700">Demo data only</span>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* Core Concept Strip */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">
            The QueueLess Flow
          </p>
          <h2 className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-ink-900">
            Seven calm steps from entry scan to service
          </h2>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-7">
          {JOURNEY_STEPS.map(({ label, detail, icon: Icon }, index) => (
            <Card key={label} padding="sm" className="flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <span className="text-xs font-semibold text-ink-400 tabular-nums">
                  0{index + 1}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-ink-900">{label}</h3>
              <p className="mt-1 text-xs text-ink-600 leading-relaxed">{detail}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Capabilities */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">
              Built for Real-World Queues
            </p>
            <h2 className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-ink-900">
              Designed for accuracy, fairness, and calmer spaces
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {CAPABILITIES.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="flex gap-4 rounded-2xl border border-line bg-canvas/60 p-6"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-ink-900">{title}</h3>
                  <p className="mt-1.5 text-sm text-ink-600 leading-relaxed">{description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Portal entry points */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">
            Role-Based Foundation
          </p>
          <h2 className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-ink-900">
            Preview the three QueueLess interfaces
          </h2>
          <p className="mt-2 text-sm text-ink-600">
            Authentication and live backend APIs connect in later phases. These Phase 2 foundations
            showcase layout, navigation, and design-system structure with clearly marked demo data.
          </p>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          <Card className="flex flex-col justify-between">
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                <QrCode className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-lg font-semibold text-ink-900">Customer Experience</h3>
              <p className="mt-1.5 text-sm text-ink-600 leading-relaxed">
                Mobile-first token dashboard, live queue tracking layout, estimated return window,
                and arrival verification readiness.
              </p>
            </div>
            <div className="mt-6">
              <Button as={Link} to="/customer" variant="secondary" className="w-full">
                Open Customer Portal
              </Button>
            </div>
          </Card>

          <Card className="flex flex-col justify-between">
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Users className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-lg font-semibold text-ink-900">Staff Console</h3>
              <p className="mt-1.5 text-sm text-ink-600 leading-relaxed">
                Counter controls, arrival verification badges, queue management table, delay
                awareness, and priority oversight layout.
              </p>
            </div>
            <div className="mt-6">
              <Button as={Link} to="/staff" variant="secondary" className="w-full">
                Open Staff Console
              </Button>
            </div>
          </Card>

          <Card className="flex flex-col justify-between">
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-lg font-semibold text-ink-900">Admin Console</h3>
              <p className="mt-1.5 text-sm text-ink-600 leading-relaxed">
                Establishment setup overview, return-window accuracy KPIs, dual-QR governance, and
                priority audit preview.
              </p>
            </div>
            <div className="mt-6">
              <Button as={Link} to="/admin" variant="secondary" className="w-full">
                Open Admin Console
              </Button>
            </div>
          </Card>
        </div>
      </section>
    </PublicLayout>
  );
}
