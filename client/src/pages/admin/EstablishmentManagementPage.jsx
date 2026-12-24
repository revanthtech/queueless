import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Plus, Lock, AlertCircle, CheckCircle2 } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DemoNoticeBanner } from '../../components/common/DemoNoticeBanner';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { LoadingState } from '../../components/ui/LoadingState';
import { DEMO_ESTABLISHMENTS } from '../../services/demoData';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function EstablishmentManagementPage() {
  useDocumentTitle('Establishments');
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [est, setEst] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [services, setServices] = useState([]);
  const [counters, setCounters] = useState([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [deptName, setDeptName] = useState('');
  const [svcForm, setSvcForm] = useState({ department_id: '', name: '', token_prefix: 'OPD', default_service_minutes: 10 });
  const [cntForm, setCntForm] = useState({ service_id: '', label: '' });

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [eRes, dRes, sRes, cRes] = await Promise.all([
        apiClient.getAdminEstablishment(),
        apiClient.getAdminDepartments(),
        apiClient.getAdminServices(),
        apiClient.getAdminCounters(),
      ]);
      setEst(eRes.data);
      const dList = dRes.data || [];
      const sList = sRes.data || [];
      setDepartments(dList);
      setServices(sList);
      setCounters(cRes.data || []);
      setSvcForm((f) => ({ ...f, department_id: f.department_id || dList[0]?.id || '' }));
      setCntForm((f) => ({ ...f, service_id: f.service_id || sList[0]?.id || '' }));
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function addDepartment(e) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiClient.createAdminDepartment({ name: deptName.trim() });
      setDeptName('');
      setFeedback({ kind: 'success', message: 'Department created.' });
      await loadAll();
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    }
  }

  async function addService(e) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiClient.createAdminService(Number(svcForm.department_id), {
        name: svcForm.name.trim(),
        token_prefix: svcForm.token_prefix.trim(),
        default_service_minutes: Number(svcForm.default_service_minutes),
      });
      setSvcForm((f) => ({ ...f, name: '' }));
      setFeedback({ kind: 'success', message: 'Service created.' });
      await loadAll();
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    }
  }

  async function toggleAccepting(svc) {
    try {
      await apiClient.updateAdminService(svc.id, { is_accepting_tokens: !svc.is_accepting_tokens });
      await loadAll();
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    }
  }

  async function addCounter(e) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiClient.createAdminCounter(Number(cntForm.service_id), { label: cntForm.label.trim() });
      setCntForm((f) => ({ ...f, label: '' }));
      setFeedback({ kind: 'success', message: 'Counter added.' });
      await loadAll();
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    }
  }

  if (isAdmin) {
    return (
      <DashboardLayout role="admin">
        <PageHeader
          eyebrow="Establishment Setup"
          title={est?.name || 'Venue Configuration'}
          description="Manage departments, services, and counters scoped to your authorized establishment."
        />

        {feedback && (
          <div
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            className={`mb-5 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
              feedback.kind === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            {feedback.kind === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
            <span>{feedback.message}</span>
          </div>
        )}

        {loading && !est ? (
          <LoadingState label="Loading venue configuration…" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-3 items-start">
            <Card>
              <CardHeader title={`Departments (${departments.length})`} />
              <form onSubmit={addDepartment} className="flex gap-2 mb-4">
                <input
                  required
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  placeholder="New department"
                  className="min-h-10 flex-1 rounded-xl border border-line-strong px-3 text-sm"
                />
                <Button type="submit" size="sm"><Plus className="h-4 w-4" /></Button>
              </form>
              <ul className="divide-y divide-line text-sm">
                {departments.map((d) => (
                  <li key={d.id} className="py-2.5 flex items-center justify-between gap-2">
                    <span className="font-medium text-ink-900">{d.name}</span>
                    <StatusBadge status={d.is_active ? 'ACTIVE' : 'CLOSED'} labelOverride={d.is_active ? 'Active' : 'Off'} />
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader title={`Services (${services.length})`} />
              <form onSubmit={addService} className="space-y-2 mb-4">
                <select
                  required
                  value={svcForm.department_id}
                  onChange={(e) => setSvcForm((f) => ({ ...f, department_id: e.target.value }))}
                  className="min-h-10 w-full rounded-xl border border-line-strong px-3 text-sm"
                >
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <input
                  required
                  value={svcForm.name}
                  onChange={(e) => setSvcForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Service / doctor name"
                  className="min-h-10 w-full rounded-xl border border-line-strong px-3 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    maxLength={8}
                    value={svcForm.token_prefix}
                    onChange={(e) => setSvcForm((f) => ({ ...f, token_prefix: e.target.value }))}
                    placeholder="Prefix"
                    className="min-h-10 rounded-xl border border-line-strong px-3 text-sm uppercase"
                  />
                  <input
                    type="number"
                    min={1}
                    max={240}
                    required
                    value={svcForm.default_service_minutes}
                    onChange={(e) => setSvcForm((f) => ({ ...f, default_service_minutes: e.target.value }))}
                    placeholder="Avg min"
                    className="min-h-10 rounded-xl border border-line-strong px-3 text-sm tabular-nums"
                  />
                </div>
                <Button type="submit" size="sm" className="w-full" disabled={departments.length === 0}>
                  <Plus className="h-4 w-4" /> Add service
                </Button>
              </form>
              <ul className="divide-y divide-line text-sm">
                {services.map((s) => (
                  <li key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-ink-900 truncate">{s.name}</p>
                      <p className="text-xs text-ink-500">{s.token_prefix} · {s.default_service_minutes}m base</p>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => toggleAccepting(s)}>
                      {s.is_accepting_tokens ? 'Pause' : 'Resume'}
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader title={`Counters (${counters.length})`} />
              <form onSubmit={addCounter} className="space-y-2 mb-4">
                <select
                  required
                  value={cntForm.service_id}
                  onChange={(e) => setCntForm((f) => ({ ...f, service_id: e.target.value }))}
                  className="min-h-10 w-full rounded-xl border border-line-strong px-3 text-sm"
                >
                  {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <div className="flex gap-2">
                  <input
                    required
                    value={cntForm.label}
                    onChange={(e) => setCntForm((f) => ({ ...f, label: e.target.value }))}
                    placeholder="e.g. Room 3"
                    className="min-h-10 flex-1 rounded-xl border border-line-strong px-3 text-sm"
                  />
                  <Button type="submit" size="sm" disabled={services.length === 0}><Plus className="h-4 w-4" /></Button>
                </div>
              </form>
              <ul className="divide-y divide-line text-sm">
                {counters.map((c) => (
                  <li key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-ink-900 truncate">{c.label}</p>
                      <p className="text-xs text-ink-500 truncate">{c.service_name}</p>
                    </div>
                    <StatusBadge status={c.status} />
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        )}
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout role="admin">
      <DemoNoticeBanner compact className="mb-5" />
      <PageHeader
        eyebrow="Configuration Preview"
        title="Establishments"
        description="Sign in as Admin to create and manage departments, services, and counters."
        actions={
          <Button as={Link} to="/login">
            <Lock className="h-4 w-4" aria-hidden="true" />
            Sign in as Admin
          </Button>
        }
      />
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {DEMO_ESTABLISHMENTS.map((estItem) => (
          <Card key={estItem.id} className="flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <StatusBadge status={estItem.status} />
              </div>
              <h2 className="mt-4 text-base font-semibold text-ink-900">{estItem.name}</h2>
              <p className="text-xs text-ink-500 mt-0.5">{estItem.category}</p>
            </div>
          </Card>
        ))}
      </div>
    </DashboardLayout>
  );
}
