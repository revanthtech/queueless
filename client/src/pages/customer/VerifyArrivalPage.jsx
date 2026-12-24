import { useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { AlertCircle, ShieldCheck, ArrowRight } from 'lucide-react';
import { PublicLayout } from '../../components/layout/PublicLayout';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { apiClient } from '../../services/apiClient';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

function extractTrackingToken(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parts = new URL(trimmed).pathname.split('/').filter(Boolean);
      return decodeURIComponent(parts[parts.length - 1] || '');
    } catch {
      return '';
    }
  }
  return trimmed;
}

/**
 * Handles native phone camera scans of the Step 2 ARRIVAL_VERIFICATION QR code.
 * Never marks arrival verified without authoritative server-side validation.
 */
export function VerifyArrivalPage() {
  useDocumentTitle('Verify Physical Arrival');
  const { qrToken } = useParams();
  const navigate = useNavigate();

  const [trackingInput, setTrackingInput] = useState(() => {
    try {
      return sessionStorage.getItem('queueless_last_tracking_token') || '';
    } catch {
      return '';
    }
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    const trackingToken = extractTrackingToken(trackingInput);
    if (!trackingToken) {
      setError('Please enter your private tracking token or paste your token link.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await apiClient.verifyArrival(trackingToken, qrToken);
      setResult({ ...res.data, trackingToken });
    } catch (err) {
      setError(err.message || 'Arrival verification failed. Please ask reception staff for help.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicLayout>
      <div className="mx-auto max-w-xl px-4 py-10 sm:px-6 sm:py-16">
        <PageHeader
          eyebrow="Step 2 · Return Check-In"
          title="Confirm your arrival"
          description="Confirm your digital token below so QueueLess can verify you have returned to the right venue."
        />

        {result ? (
          <Card className="border-emerald-200 bg-emerald-50/50">
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-6 w-6 mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
              <div>
                <h2 className="text-lg font-semibold text-ink-900">
                  {result.token_code} — Arrival Verified
                </h2>
                <p className="mt-1 text-sm text-ink-700 leading-relaxed">{result.message}</p>
                <div className="mt-5">
                  <Button
                    as={Link}
                    to={`/customer/token/${encodeURIComponent(result.trackingToken)}`}
                    size="lg"
                  >
                    Open my token
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        ) : (
          <Card>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="verify-tracking-token"
                  className="block text-sm font-semibold text-ink-900"
                >
                  Your private token code or link
                </label>
                <p className="mt-1 text-xs text-ink-600">
                  This links the desk QR code to your active queue token securely on the server.
                </p>
                <input
                  id="verify-tracking-token"
                  type="text"
                  value={trackingInput}
                  onChange={(e) => {
                    setTrackingInput(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="trk_... or paste your QueueLess token URL"
                  autoComplete="off"
                  className="mt-2 min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
                >
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between pt-2">
                <Button
                  variant="secondary"
                  onClick={() => navigate('/register')}
                >
                  Need a new token?
                </Button>
                <Button type="submit" size="lg" disabled={submitting}>
                  {submitting ? 'Verifying…' : 'Verify my arrival'}
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>
    </PublicLayout>
  );
}
