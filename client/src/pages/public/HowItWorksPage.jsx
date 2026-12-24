import { Link } from 'react-router-dom';
import {
  QrCode,
  Layers,
  Ticket,
  Footprints,
  Bell,
  ShieldCheck,
  UserCheck,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { PublicLayout } from '../../components/layout/PublicLayout';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const WORKFLOW = [
  {
    step: '01',
    title: 'Scan the initial registration QR',
    icon: QrCode,
    description:
      'Customers scan the physical QR displayed at the entrance. The server validates it is an active REGISTRATION code so off-site users cannot stuff the queue.',
  },
  {
    step: '02',
    title: 'Select department, doctor, or service',
    icon: Layers,
    description:
      'Active services appear with current load and an initial estimated wait range — never an exact guaranteed time.',
  },
  {
    step: '03',
    title: 'Receive a digital queue token',
    icon: Ticket,
    description:
      'A unique daily token code (for example, OPD-014) is issued alongside a private tracking link and an optional travel-time buffer.',
  },
  {
    step: '04',
    title: 'Leave the waiting area freely',
    icon: Footprints,
    description:
      'No need to sit in a crowded lobby. Customers track queue progress remotely from any modern mobile browser.',
  },
  {
    step: '05',
    title: 'Follow return-window & delay alerts',
    icon: Bell,
    description:
      'Windows adjust dynamically as services finish, counters open or pause, delays arise, or priority cases require urgent handling.',
  },
  {
    step: '06',
    title: 'Return and scan the second QR',
    icon: ShieldCheck,
    description:
      'Back on-site, customers scan a separate ARRIVAL_VERIFICATION QR at the check-in desk to prove physical presence. Entry QR codes cannot substitute.',
  },
  {
    step: '07',
    title: 'Staff verifies and calls the token',
    icon: UserCheck,
    description:
      'Verified tokens show clearly on the Staff console. Staff calls the next eligible customer and records completion, delays, or absences with full history.',
  },
];

export function HowItWorksPage() {
  useDocumentTitle('How It Works');

  return (
    <PublicLayout>
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
        <PageHeader
          eyebrow="Workflow Guide"
          title="How QueueLess keeps waiting rooms calm"
          description="Built around dual-QR physical verification and uncertainty-aware estimated return windows."
          actions={
            <Button as={Link} to="/customer/track">
              View demo tracking
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          }
        />

        {/* Dual QR comparison */}
        <div className="grid gap-5 md:grid-cols-2 mb-10">
          <Card className="border-brand-200 bg-brand-50/40">
            <div className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-wider text-brand-800">
              <QrCode className="h-4 w-4" aria-hidden="true" />
              Step 1 · Entry Checkpoint
            </div>
            <h2 className="mt-2 text-lg font-semibold text-ink-900">Registration QR Code</h2>
            <p className="mt-1.5 text-sm text-ink-600 leading-relaxed">
              Placed at the main entrance or reception desk. Validates initial physical arrival and
              lets customers choose a service to obtain a digital token.
            </p>
          </Card>

          <Card className="border-emerald-200 bg-emerald-50/40">
            <div className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-wider text-emerald-800">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Step 2 · Return Checkpoint
            </div>
            <h2 className="mt-2 text-lg font-semibold text-ink-900">
              Arrival Verification QR Code
            </h2>
            <p className="mt-1.5 text-sm text-ink-600 leading-relaxed">
              Placed at the waiting-zone check-in desk. Confirms the customer has returned before
              staff calls their turn. Separate and non-interchangeable with Step 1.
            </p>
          </Card>
        </div>

        {/* Step list */}
        <div className="space-y-4">
          {WORKFLOW.map(({ step, title, icon: Icon, description }) => (
            <Card key={step} padding="md" className="flex gap-4 items-start">
              <div className="flex flex-col items-center shrink-0">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-muted border border-line text-brand-700">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="mt-1.5 text-[11px] font-semibold text-ink-400 tabular-nums">
                  {step}
                </span>
              </div>
              <div>
                <h3 className="text-base font-semibold text-ink-900">{title}</h3>
                <p className="mt-1 text-sm text-ink-600 leading-relaxed">{description}</p>
              </div>
            </Card>
          ))}
        </div>

        {/* Promise callout */}
        <Card className="mt-10 border-amber-200 bg-amber-50/60">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-ink-900">
                Why QueueLess never promises exact waiting times
              </h2>
              <p className="mt-1 text-sm text-ink-700 leading-relaxed">
                Real appointments and service cases naturally vary. Emergencies happen, counters
                pause, and complex visits take longer. Showing honest estimated return windows —
                with clear updates when conditions shift — protects customer trust and prevents
                crowding.
              </p>
            </div>
          </div>
        </Card>
      </div>
    </PublicLayout>
  );
}
