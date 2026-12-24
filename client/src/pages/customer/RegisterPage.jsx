import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Clock,
  Navigation,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { PublicLayout } from '../../components/layout/PublicLayout';
import { QrScanner } from '../../components/common/QrScanner';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { LoadingState } from '../../components/ui/LoadingState';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { apiClient } from '../../services/apiClient';
import { createClientIdempotencyKey } from '../../utils/qrInput';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { cn } from '../../utils/formatters';

export function RegisterPage() {
  useDocumentTitle('Join a Queue');
  const navigate = useNavigate();
  const { qrToken: routeQrToken } = useParams();

  const [loading, setLoading] = useState(Boolean(routeQrToken));
  const [error, setError] = useState('');
  const [qrPayload, setQrPayload] = useState(null);
  const [selectedServiceId, setSelectedServiceId] = useState(null);
  const [customerName, setCustomerName] = useState('');
  const [travelBuffer, setTravelBuffer] = useState(10);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Stable key per registration form session prevents duplicate token creation on double-tap/retry
  const idempotencyKeyRef = useRef(createClientIdempotencyKey());

  async function loadQr(token) {
    setLoading(true);
    setError('');
    setSubmitError('');
    setQrPayload(null);
    setSelectedServiceId(null);
    idempotencyKeyRef.current = createClientIdempotencyKey();

    try {
      const response = await apiClient.getRegistrationQr(token);
      const data = response.data;
      setQrPayload(data);

      // Pre-select the first open service and its default travel buffer
      for (const dept of data.departments || []) {
        const openSvc = dept.services.find((s) => s.is_accepting_tokens);
        if (openSvc) {
          setSelectedServiceId(openSvc.id);
          setTravelBuffer(openSvc.default_travel_buffer_minutes ?? 10);
          break;
        }
      }
    } catch (err) {
      setError(err.message || 'We could not validate this registration QR code.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (routeQrToken) {
      loadQr(routeQrToken);
    } else {
      setQrPayload(null);
      setError('');
      setLoading(false);
    }
  }, [routeQrToken]);

  function handleQrScanned(token) {
    navigate(`/register/${encodeURIComponent(token)}`);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!qrPayload || !selectedServiceId || submitting) return;

    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await apiClient.registerToken({
        qr_token: qrPayload.qr_token,
        service_id: selectedServiceId,
        customer_name: customerName.trim() || undefined,
        travel_time_buffer_minutes: travelBuffer,
        idempotency_key: idempotencyKeyRef.current,
      });
      const token = res.data;
      try {
        sessionStorage.setItem('queueless_last_tracking_token', token.tracking_token);
      } catch {
        // Ignore storage restrictions in private browsing
      }
      navigate(`/customer/token/${encodeURIComponent(token.tracking_token)}`);
    } catch (err) {
      setSubmitError(err.message || 'Could not issue a token. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const allServices = (qrPayload?.departments || []).flatMap((d) => d.services);
  const selectedService = allServices.find((s) => s.id === selectedServiceId) || null;
  const maxBuffer = selectedService?.max_travel_buffer_minutes ?? 60;
  const bufferChoices = [0, 5, 10, 15, 20, 30, 45, 60].filter((n) => n <= maxBuffer);

  return (
    <PublicLayout>
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <PageHeader
          eyebrow="Step 1 · Physical Check-In"
          title="Join a queue"
          description="Scan the entrance Registration QR code displayed at the venue to choose a service and receive your digital token."
        />

        {!routeQrToken && !loading && (
          <QrScanner
            expectedTitle="Scan Entrance Registration QR (Step 1)"
            helperText="Do not use the Arrival Verification QR here — Step 1 is only for joining the queue when you first arrive."
            manualPlaceholder="Paste registration QR code or link (reg_...)"
            onScan={handleQrScanned}
          />
        )}

        {loading && <LoadingState label="Validating QR code with server…" />}

        {!loading && error && (
          <Card className="max-w-lg mx-auto border-rose-200 bg-rose-50/50">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 mt-0.5 shrink-0 text-rose-700" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-ink-900">QR code could not be used</h2>
                <p className="mt-1 text-sm text-ink-700 leading-relaxed">{error}</p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <Button as={Link} to="/register" variant="secondary" size="md">
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    Scan another QR
                  </Button>
                  <Button as={Link} to="/how-it-works" variant="ghost" size="md">
                    How the two QRs work
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        )}

        {!loading && !error && qrPayload && (
          <form onSubmit={handleSubmit} className="space-y-6">
            <Card className="border-brand-200 bg-brand-50/40">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
                    <Building2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">
                      Verified Registration Checkpoint
                    </p>
                    <h2 className="text-lg font-semibold text-ink-900">
                      {qrPayload.establishment.name}
                    </h2>
                    <p className="text-xs text-ink-600">{qrPayload.checkpoint_label}</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Server validated
                </span>
              </div>
            </Card>

            {/* Department & Service Selection */}
            <Card>
              <CardHeader
                title="1. Choose a department or service"
                subtitle="Wait times are always estimated ranges, never exact guarantees."
              />

              {(qrPayload.departments || []).length === 0 ? (
                <p className="text-sm text-ink-600">
                  No active services are available right now. Please check with reception staff.
                </p>
              ) : (
                <div className="space-y-5">
                  {qrPayload.departments.map((dept) => (
                    <div key={dept.id}>
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-500 mb-2.5">
                        {dept.name}
                      </p>
                      <div className="grid gap-3">
                        {dept.services.map((service) => {
                          const isSelected = service.id === selectedServiceId;
                          const canSelect = service.is_accepting_tokens;
                          return (
                            <label
                              key={service.id}
                              className={cn(
                                'flex flex-col gap-2 rounded-xl border p-4 transition-colors sm:flex-row sm:items-center sm:justify-between',
                                !canSelect
                                  ? 'border-line bg-surface-muted/60 opacity-70 cursor-not-allowed'
                                  : isSelected
                                    ? 'border-brand-600 bg-brand-50/50 cursor-pointer ring-1 ring-brand-600'
                                    : 'border-line bg-surface hover:bg-canvas cursor-pointer',
                              )}
                            >
                              <div className="flex items-start gap-3">
                                <input
                                  type="radio"
                                  name="service_id"
                                  value={service.id}
                                  checked={isSelected}
                                  disabled={!canSelect}
                                  onChange={() => {
                                    setSelectedServiceId(service.id);
                                    setTravelBuffer(service.default_travel_buffer_minutes ?? 10);
                                  }}
                                  className="mt-1 h-4 w-4 accent-teal-700"
                                />
                                <div>
                                  <p className="text-sm sm:text-base font-semibold text-ink-900">
                                    {service.name}
                                  </p>
                                  <p className="text-xs text-ink-600 tabular-nums mt-0.5">
                                    {service.waiting_count} waiting · {service.active_counters}{' '}
                                    active counter{service.active_counters === 1 ? '' : 's'}
                                  </p>
                                  {service.delay_reason && (
                                    <p className="mt-1 text-xs font-medium text-amber-800">
                                      Delay note: {service.delay_reason}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 pl-7 sm:pl-0 shrink-0">
                                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-700 tabular-nums">
                                  <Clock className="h-3 w-3 text-brand-600" aria-hidden="true" />
                                  {service.estimated_wait_range}
                                </span>
                                <StatusBadge
                                  status={
                                    !canSelect
                                      ? 'PAUSED'
                                      : service.active_counters > 0
                                        ? 'ACTIVE'
                                        : 'PAUSED'
                                  }
                                />
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Optional details & travel buffer */}
            <Card>
              <CardHeader
                title="2. Optional details"
                subtitle="No account or password needed. We never collect medical diagnoses."
              />

              <div className="space-y-5">
                <div>
                  <label
                    htmlFor="reg-customer-name"
                    className="block text-sm font-semibold text-ink-900"
                  >
                    Display name or initials (optional)
                  </label>
                  <input
                    id="reg-customer-name"
                    type="text"
                    maxLength={40}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. A. Rao"
                    className="mt-1.5 min-h-11 w-full max-w-sm rounded-xl border border-line-strong bg-surface px-3.5 py-2 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>

                <div>
                  <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-900">
                    <Navigation className="h-4 w-4 text-brand-600" aria-hidden="true" />
                    How many minutes do you need to travel back?
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Travel-time buffer">
                    {bufferChoices.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setTravelBuffer(mins)}
                        aria-pressed={travelBuffer === mins}
                        className={cn(
                          'min-h-11 rounded-xl border px-3.5 py-2 text-sm font-medium tabular-nums cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                          travelBuffer === mins
                            ? 'border-brand-600 bg-brand-600 text-white'
                            : 'border-line bg-surface text-ink-700 hover:bg-surface-muted',
                        )}
                      >
                        {mins === 0 ? 'Stay nearby' : `${mins} min`}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-ink-600">
                    This only adjusts when we remind you to head back — never your place in line.
                  </p>
                </div>
              </div>
            </Card>

            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Button as={Link} to="/register" variant="secondary" size="lg">
                Scan a different QR
              </Button>
              <Button
                type="submit"
                size="lg"
                disabled={!selectedServiceId || submitting}
                className="w-full sm:w-auto"
              >
                {submitting ? 'Issuing token…' : 'Get my digital token'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </form>
        )}
      </div>
    </PublicLayout>
  );
}
