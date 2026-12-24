import { Link } from 'react-router-dom';
import { ArrowLeft, QrCode, ShieldCheck, Clock, Info } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DemoNoticeBanner } from '../../components/common/DemoNoticeBanner';
import { ReturnWindowDisplay } from '../../components/common/ReturnWindowDisplay';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatusBadge, PriorityBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { DEMO_CUSTOMER_TOKEN } from '../../services/demoData';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const DETAIL_ROWS = [
  { label: 'Establishment', value: DEMO_CUSTOMER_TOKEN.establishmentName },
  { label: 'Category', value: DEMO_CUSTOMER_TOKEN.establishmentCategory },
  { label: 'Department', value: DEMO_CUSTOMER_TOKEN.departmentName },
  { label: 'Service / Doctor', value: DEMO_CUSTOMER_TOKEN.serviceName },
  { label: 'Issued At (sample)', value: DEMO_CUSTOMER_TOKEN.issuedAt },
  { label: 'Entry QR Checkpoint', value: DEMO_CUSTOMER_TOKEN.registrationQrLabel },
  { label: 'Counter Assignment', value: DEMO_CUSTOMER_TOKEN.counterLabel },
];

export function TokenDetailsPage() {
  useDocumentTitle('Token Details');

  return (
    <DashboardLayout role="customer">
      <DemoNoticeBanner compact className="mb-5" />

      <PageHeader
        eyebrow="Digital Ticket"
        title={`Token ${DEMO_CUSTOMER_TOKEN.tokenCode}`}
        description="Full details of your sample queue ticket and what to bring when you return."
        actions={
          <Button as={Link} to="/customer/track" variant="secondary" size="md">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to tracking
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 lg:order-2 space-y-5">
          <ReturnWindowDisplay
            tone="highlight"
            size="prominent"
            startLabel={DEMO_CUSTOMER_TOKEN.estimatedWindowStart}
            endLabel={DEMO_CUSTOMER_TOKEN.estimatedWindowEnd}
            travelTimeBufferMinutes={DEMO_CUSTOMER_TOKEN.travelTimeBufferMinutes}
            recommendedPromptAt={DEMO_CUSTOMER_TOKEN.recommendedPromptAt}
          />

          <Card>
            <CardHeader title="How arrival check works" />
            <ul className="space-y-3.5 text-sm text-ink-700 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <ShieldCheck
                  className="h-4 w-4 mt-1 shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
                <span>
                  When you return, scan the{' '}
                  <strong className="text-ink-900">Arrival Verification QR</strong> at the desk.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <QrCode className="h-4 w-4 mt-1 shrink-0 text-brand-700" aria-hidden="true" />
                <span>The entrance QR code cannot be used again for return check-in.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="h-4 w-4 mt-1 shrink-0 text-amber-700" aria-hidden="true" />
                <span>
                  Your travel buffer only changes when you are reminded — never your queue position.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Info className="h-4 w-4 mt-1 shrink-0 text-ink-500" aria-hidden="true" />
                <span>
                  Cancellation, saved travel buffer edits, and camera scanning activate in Phases
                  4–7.
                </span>
              </li>
            </ul>
          </Card>
        </div>

        <Card className="lg:col-span-7 lg:order-1">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-line">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">
                Token Code
              </p>
              <p className="text-4xl sm:text-5xl font-bold tracking-tight text-ink-900 tabular-nums mt-1 leading-none">
                {DEMO_CUSTOMER_TOKEN.tokenCode}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={DEMO_CUSTOMER_TOKEN.status} className="text-sm px-3 py-1.5" />
              <PriorityBadge level={DEMO_CUSTOMER_TOKEN.priorityLevel} />
            </div>
          </div>

          <dl className="mt-4 divide-y divide-line">
            {DETAIL_ROWS.map((row) => (
              <div
                key={row.label}
                className="flex flex-col gap-0.5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <dt className="text-sm text-ink-600 shrink-0">{row.label}</dt>
                <dd className="text-sm sm:text-base font-medium text-ink-900 sm:text-right break-words">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </DashboardLayout>
  );
}
