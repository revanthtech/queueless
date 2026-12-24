import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Lock, Save, UserPlus, Users } from 'lucide-react';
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

export function AdminSettingsPage() {
  useDocumentTitle('Settings & Staff');
  const { user, loading: authLoading } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [settings, setSettings] = useState(null);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [staffForm, setStaffForm] = useState({ full_name: '', email: '', password: '', role: 'STAFF' });

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [sRes, uRes] = await Promise.all([apiClient.getAdminSettings(), apiClient.getAdminStaff()]);
      setSettings(sRes.data);
      setStaff(uRes.data || []);
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function saveSettings(e) {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiClient.updateAdminSettings({
        ...settings,
        prefer_verified_on_call: Boolean(settings.prefer_verified_on_call),
      });
      setSettings(res.data);
      setFeedback({ kind: 'success', message: 'Queue prediction settings saved.' });
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    }
  }

  async function addStaff(e) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiClient.createAdminStaff(staffForm);
      setStaffForm({ full_name: '', email: '', password: '', role: 'STAFF' });
      setFeedback({ kind: 'success', message: 'Staff account created with salted scrypt password hash.' });
      await loadData();
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    }
  }

  async function toggleStaffActive(member) {
    setFeedback(null);
    try {
      await apiClient.updateAdminStaff(member.public_id, { is_active: !member.is_active });
      setFeedback({
        kind: 'success',
        message: member.is_active
          ? `${member.full_name} deactivated and sessions revoked.`
          : `${member.full_name} reactivated.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({ kind: 'error', message: err.message });
    }
  }

  return (
    <DashboardLayout role="admin">
      <PageHeader
        eyebrow="Administration"
        title="Settings & Staff"
        description="Configure estimated return-window bounds, missed-turn rules, and authorized establishment accounts."
      />

      {!authLoading && !isAdmin && (
        <EmptyState
          icon={Lock}
          title="Admin sign-in required"
          description="Sign in with an Admin account to manage queue settings and staff accounts."
          action={<Button as={Link} to="/login">Sign in as Admin</Button>}
        />
      )}

      {isAdmin && feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`mb-5 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            feedback.kind === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedback.message}</span>
        </div>
      )}

      {isAdmin && loading && <LoadingState label="Loading settings and staff…" />}

      {isAdmin && !loading && settings && (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          <Card className="lg:col-span-6">
            <CardHeader title="Queue & Prediction Settings" subtitle="Applies as the establishment default." />
            <form onSubmit={saveSettings} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  ['min_window_spread_minutes', 'Min window spread (min)'],
                  ['max_window_spread_minutes', 'Max window spread (min)'],
                  ['default_travel_buffer_minutes', 'Default travel buffer (min)'],
                  ['max_travel_buffer_minutes', 'Max travel buffer (min)'],
                  ['delay_alert_threshold_minutes', 'Delay alert threshold (min)'],
                  ['grace_period_minutes', 'Grace period (min)'],
                  ['requeue_offset_positions', 'Re-queue offset'],
                  ['max_missed_turns', 'Max missed turns'],
                ].map(([key, label]) => (
                  <div key={key}>
                    <label htmlFor={`set-${key}`} className="block text-xs font-semibold text-ink-700 mb-1">
                      {label}
                    </label>
                    <input
                      id={`set-${key}`}
                      type="number"
                      value={settings[key] ?? 0}
                      onChange={(e) => setSettings((s) => ({ ...s, [key]: Number(e.target.value) }))}
                      className="min-h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm tabular-nums"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label htmlFor="set-policy" className="block text-xs font-semibold text-ink-700 mb-1">
                  Missed-turn policy
                </label>
                <select
                  id="set-policy"
                  value={settings.missed_turn_policy}
                  onChange={(e) => setSettings((s) => ({ ...s, missed_turn_policy: e.target.value }))}
                  className="min-h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm"
                >
                  <option value="REQUEUE_OFFSET">Re-queue N positions behind</option>
                  <option value="MOVE_TO_END">Move to end of queue</option>
                  <option value="MARK_MISSED">Mark missed after limit</option>
                </select>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-ink-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.prefer_verified_on_call)}
                  onChange={(e) => setSettings((s) => ({ ...s, prefer_verified_on_call: e.target.checked }))}
                  className="h-4 w-4 accent-teal-700"
                />
                Prefer physically verified arrivals in Call Next
              </label>

              <Button type="submit">
                <Save className="h-4 w-4" aria-hidden="true" />
                Save settings
              </Button>
            </form>
          </Card>

          <div className="lg:col-span-6 space-y-6">
            <Card>
              <CardHeader title="Create Staff / Admin Account" />
              <form onSubmit={addStaff} className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  placeholder="Full name"
                  value={staffForm.full_name}
                  onChange={(e) => setStaffForm((f) => ({ ...f, full_name: e.target.value }))}
                  className="min-h-10 rounded-xl border border-line-strong px-3 text-sm"
                />
                <input
                  required
                  type="email"
                  placeholder="Work email"
                  value={staffForm.email}
                  onChange={(e) => setStaffForm((f) => ({ ...f, email: e.target.value }))}
                  className="min-h-10 rounded-xl border border-line-strong px-3 text-sm"
                />
                <input
                  required
                  type="password"
                  minLength={8}
                  placeholder="Password (min 8 chars)"
                  value={staffForm.password}
                  onChange={(e) => setStaffForm((f) => ({ ...f, password: e.target.value }))}
                  className="min-h-10 rounded-xl border border-line-strong px-3 text-sm"
                />
                <select
                  value={staffForm.role}
                  onChange={(e) => setStaffForm((f) => ({ ...f, role: e.target.value }))}
                  className="min-h-10 rounded-xl border border-line-strong px-3 text-sm"
                >
                  <option value="STAFF">STAFF</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
                <Button type="submit" className="sm:col-span-2">
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  Create account
                </Button>
              </form>
            </Card>

            <Card>
              <CardHeader title="Establishment Accounts" action={<Users className="h-4 w-4 text-ink-500" />} />
              <div className="divide-y divide-line">
                {staff.map((m) => (
                  <div key={m.public_id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-1 last:pb-1">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink-900 truncate">{m.full_name}</p>
                      <p className="text-xs text-ink-600 truncate">
                        {m.email} · {m.role}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge status={m.is_active ? 'ACTIVE' : 'CLOSED'} labelOverride={m.is_active ? 'Active' : 'Inactive'} />
                      {m.public_id !== user?.public_id && (
                        <Button variant="secondary" size="sm" onClick={() => toggleStaffActive(m)}>
                          {m.is_active ? 'Deactivate' : 'Reactivate'}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
