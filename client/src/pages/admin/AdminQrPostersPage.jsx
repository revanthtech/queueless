import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { QrCode, Printer, RotateCw, Ban, Plus, AlertCircle, ShieldCheck, Lock } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function AdminQrPostersPage() {
  useDocumentTitle('QR Posters');
  const { user, loading: authLoading } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [qrCodes, setQrCodes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [label, setLabel] = useState('');
  const [qrType, setQrType] = useState('REGISTRATION');
  const [busy, setBusy] = useState(false);

  const loadQrCodes = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.getAdminQrCodes(true);
      setQrCodes(res.data || []);
    } catch (err) {
      setError(err.message || 'Could not load QR codes.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadQrCodes();
  }, [loadQrCodes]);

  async function handleCreate(e) {
    e.preventDefault();
    if (!label.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await apiClient.createAdminQrCode({ qr_type: qrType, label: label.trim() });
      setLabel('');
      await loadQrCodes();
    } catch (err) {
      setError(err.message || 'Failed to generate QR code.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRotate(id) {
    setBusy(true);
    setError('');
    try {
      await apiClient.rotateAdminQrCode(id);
      await loadQrCodes();
    } catch (err) {
      setError(err.message || 'Failed to rotate QR code.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(id) {
    setBusy(true);
    setError('');
    try {
      await apiClient.revokeAdminQrCode(id);
      await loadQrCodes();
    } catch (err) {
      setError(err.message || 'Failed to revoke QR code.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <DashboardLayout role="admin">
      <div className="no-print">
        <PageHeader
          eyebrow="Dual-QR Governance"
          title="Printable QR Posters"
          description="Generate, rotate, revoke, and print distinct Step 1 (Registration) and Step 2 (Arrival Verification) QR posters. QR payloads contain opaque links only — zero PII."
          actions={
            isAdmin && (
              <Button variant="secondary" onClick={() => window.print()}>
                <Printer className="h-4 w-4" aria-hidden="true" />
                Print active posters
              </Button>
            )
          }
        />
      </div>

      {!authLoading && !isAdmin && (
        <EmptyState
          icon={Lock}
          title="Admin sign-in required"
          description="Sign in with an Admin account to generate, rotate, and print live dual-QR posters."
          action={
            <Button as={Link} to="/login">
              Sign in as Admin
            </Button>
          }
        />
      )}

      {isAdmin && (
        <>
          <Card className="mb-6 no-print">
            <CardHeader title="Generate New QR Poster" subtitle="Step 1 and Step 2 codes are never interchangeable." />
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-12 items-end">
              <div className="sm:col-span-5">
                <label htmlFor="qr-label" className="block text-xs font-semibold text-ink-700 mb-1">
                  Checkpoint label
                </label>
                <input
                  id="qr-label"
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Main Entrance Stand or Check-In Desk"
                  className="min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="qr-type" className="block text-xs font-semibold text-ink-700 mb-1">
                  QR purpose
                </label>
                <select
                  id="qr-type"
                  value={qrType}
                  onChange={(e) => setQrType(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                >
                  <option value="REGISTRATION">Step 1: Registration QR</option>
                  <option value="ARRIVAL_VERIFICATION">Step 2: Arrival Verification QR</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <Button type="submit" disabled={busy} className="w-full min-h-11">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Generate QR
                </Button>
              </div>
            </form>
          </Card>

          {error && (
            <div role="alert" className="no-print mb-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <LoadingState label="Loading QR posters…" />
          ) : qrCodes.length === 0 ? (
            <EmptyState
              icon={QrCode}
              title="No QR codes generated yet"
              description="Create a Step 1 Registration QR and a Step 2 Arrival Verification QR above."
            />
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {qrCodes.map((qr) => {
                const isReg = qr.qr_type === 'REGISTRATION';
                return (
                  <Card
                    key={qr.id}
                    className={`print-poster ${!qr.is_active ? 'opacity-65 no-print' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2 pb-3 border-b border-line">
                      <div>
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${
                            isReg ? 'text-brand-700' : 'text-emerald-700'
                          }`}
                        >
                          {isReg ? <QrCode className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                          {isReg ? 'Step 1 · Scan to Join Queue' : 'Step 2 · Scan When You Return'}
                        </span>
                        <h2 className="mt-1 text-lg font-semibold text-ink-900">{qr.label}</h2>
                      </div>
                      <StatusBadge status={qr.is_active ? 'ACTIVE' : 'CLOSED'} labelOverride={qr.is_active ? 'Active' : 'Revoked'} />
                    </div>

                    <div className="mt-4 flex flex-col items-center text-center">
                      {(qr.data_url || qr.svg) && (
                        <div className="rounded-xl border border-line bg-white p-3 w-56 h-56 flex items-center justify-center">
                          <img
                            src={qr.data_url || `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.svg)}`}
                            alt={`${isReg ? 'Step 1 Registration' : 'Step 2 Arrival Verification'} QR code for ${qr.label}`}
                            className="w-full h-full object-contain"
                          />
                        </div>
                      )}
                      <p className="mt-3 text-xs text-ink-600 max-w-xs">
                        {isReg
                          ? 'Scan with your phone camera to select a service and receive a digital queue token.'
                          : 'Scan after returning inside your estimated window to confirm physical arrival.'}
                      </p>
                      <p className="mt-1.5 text-[11px] text-ink-500 font-mono break-all">{qr.qr_token}</p>
                    </div>

                    {qr.is_active && (
                      <div className="no-print mt-4 pt-3 border-t border-line flex flex-wrap justify-end gap-2">
                        <Button variant="secondary" size="sm" disabled={busy} onClick={() => handleRotate(qr.id)}>
                          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Rotate
                        </Button>
                        <Button variant="danger" size="sm" disabled={busy} onClick={() => handleRevoke(qr.id)}>
                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          Revoke
                        </Button>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
}
