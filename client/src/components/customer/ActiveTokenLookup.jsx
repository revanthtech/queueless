import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { QrCode, Search, ArrowRight, ShieldCheck, Clock, Ticket, AlertCircle } from 'lucide-react';
import { DashboardLayout } from '../layout/DashboardLayout';
import { PageHeader } from '../ui/PageHeader';
import { Card, CardHeader } from '../ui/Card';
import { Button } from '../ui/Button';

const STORAGE_KEY = 'queueless_last_tracking_token';
const TRACKING_TOKEN_RE = /^trk_[a-zA-Z0-9_-]{20,80}$/;

function extractTrackingToken(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (TRACKING_TOKEN_RE.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const segments = url.pathname.split('/').filter(Boolean);
    const candidate = segments[segments.length - 1] || '';
    return TRACKING_TOKEN_RE.test(candidate) ? decodeURIComponent(candidate) : '';
  } catch {
    return '';
  }
}

/**
 * Shared live entry view for /customer, /customer/track, and /customer/token.
 * Redirects straight to the real Socket.IO-backed LiveTokenPage when a session token exists;
 * otherwise shows an honest empty state with QR scan & manual tracking-link lookup.
 */
export function ActiveTokenLookup({
  eyebrow = 'My Visit',
  title = 'Your digital token',
  description = 'Scan an establishment entrance QR code to get a live queue token, or open your existing private tracking link below.',
  targetBasePath = '/customer/token',
}) {
  const navigate = useNavigate();
  const [savedToken, setSavedToken] = useState(null);
  const [inputValue, setInputValue] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const existing = sessionStorage.getItem(STORAGE_KEY);
      if (existing && TRACKING_TOKEN_RE.test(existing)) {
        setSavedToken(existing);
      }
    } catch {
      // Ignore storage access errors in private browsing
    }
  }, []);

  if (savedToken) {
    return <Navigate to={`${targetBasePath}/${encodeURIComponent(savedToken)}`} replace />;
  }

  function handleLookup(e) {
    e.preventDefault();
    const token = extractTrackingToken(inputValue);
    if (!token) {
      setError('Enter a valid QueueLess tracking code (starts with trk_) or paste your full private tracking link.');
      return;
    }
    setError('');
    try {
      sessionStorage.setItem(STORAGE_KEY, token);
    } catch {
      // Ignore storage restrictions
    }
    navigate(`${targetBasePath}/${encodeURIComponent(token)}`);
  }

  return (
    <DashboardLayout role="customer">
      <PageHeader eyebrow={eyebrow} title={title} description={description} />

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <Card className="lg:col-span-7 border-line-strong/70">
          <div className="flex flex-col items-start gap-4">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
              <Ticket className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-xl font-semibold text-ink-900">No active queue token on this device</h2>
              <p className="mt-1.5 text-sm text-ink-600 leading-relaxed max-w-xl">
                QueueLess connects directly to live queue data once you scan an establishment&apos;s
                entrance registration QR code. You can wait away from the lobby and track your{' '}
                <strong>estimated return window</strong> in real time.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
              <Button as={Link} to="/register" size="lg" className="w-full sm:w-auto">
                <QrCode className="h-5 w-5" aria-hidden="true" />
                Scan Entrance QR
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button as={Link} to="/how-it-works" variant="secondary" size="lg" className="w-full sm:w-auto">
                How it works
              </Button>
            </div>
          </div>

          <form onSubmit={handleLookup} className="mt-6 pt-6 border-t border-line space-y-3">
            <label htmlFor="tracking-lookup" className="block text-sm font-semibold text-ink-900">
              Already have a token? Open your private tracking link
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="tracking-lookup"
                type="text"
                value={inputValue}
                onChange={(e) => {
                  setInputValue(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Paste link or trk_… code"
                className="min-h-11 flex-1 rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
              <Button type="submit" variant="secondary" className="min-h-11">
                <Search className="h-4 w-4" aria-hidden="true" />
                Track live token
              </Button>
            </div>
            {error && (
              <p role="alert" className="flex items-start gap-1.5 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}
          </form>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader title="How your visit works" subtitle="Simple steps, no app download required." />
          <ol className="space-y-4 text-sm text-ink-700">
            <li className="flex gap-3">
              <QrCode className="h-5 w-5 text-brand-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-ink-900">1. Scan Step 1 QR &amp; choose service</p>
                <p className="text-xs text-ink-600 mt-0.5">Receive a unique digital token and private live tracking link.</p>
              </div>
            </li>
            <li className="flex gap-3">
              <Clock className="h-5 w-5 text-brand-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-ink-900">2. Leave &amp; track your return window</p>
                <p className="text-xs text-ink-600 mt-0.5">Estimated ranges update live via Socket.IO — never guaranteed exact times.</p>
              </div>
            </li>
            <li className="flex gap-3">
              <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-ink-900">3. Return &amp; scan Step 2 Arrival QR</p>
                <p className="text-xs text-ink-600 mt-0.5">Verify physical arrival at the desk so staff know you are ready.</p>
              </div>
            </li>
          </ol>
        </Card>
      </div>
    </DashboardLayout>
  );
}
