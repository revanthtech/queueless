import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { hashPassword } from './passwordService.js';

const VALID_CATEGORIES = new Set(['HOSPITAL', 'CLINIC', 'SALON', 'DIAGNOSTIC', 'SERVICE_CENTRE', 'OTHER']);
const VALID_MISSED_POLICIES = new Set(['REQUEUE_OFFSET', 'MOVE_TO_END', 'MARK_MISSED']);

function pct(part, total) {
  if (!total || total <= 0) return null;
  return Number(((part / total) * 100).toFixed(1));
}

function cleanText(val, field, max = 100) {
  const s = typeof val === 'string' ? val.trim().replace(/\s+/g, ' ') : '';
  if (!s || s.length > max) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} is required (1–${max} characters).`);
  }
  return s;
}

export function createAdminService({ adminRepo, serviceRepo, userRepo, sessionRepo, nowFn = () => new Date() }) {
  return {
    async getEstablishment(establishmentId) {
      const est = await adminRepo.getEstablishment(establishmentId);
      if (!est) throw new AppError(404, 'ESTABLISHMENT_NOT_FOUND', 'Establishment not found.');
      return est;
    },

    async updateEstablishment({ establishmentId, body }) {
      const current = await this.getEstablishment(establishmentId);
      const name = body.name !== undefined ? cleanText(body.name, 'name', 120) : current.name;
      const category = body.category !== undefined ? String(body.category) : current.category;
      if (!VALID_CATEGORIES.has(category)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid establishment category.');
      }
      const address = body.address !== undefined ? (body.address ? String(body.address).trim().slice(0, 200) : null) : current.address;
      const timezone = body.timezone !== undefined ? cleanText(body.timezone, 'timezone', 60) : current.timezone;
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: timezone });
      } catch {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid IANA timezone identifier.');
      }
      return adminRepo.updateEstablishment({
        id: establishmentId,
        name,
        category,
        address,
        timezone,
        now: nowFn().toISOString(),
      });
    },

    async listDepartments(establishmentId) {
      const rows = await adminRepo.listDepartments(establishmentId);
      return rows.map((d) => ({ ...d, is_active: d.is_active === 1 }));
    },

    async createDepartment({ establishmentId, body }) {
      const name = cleanText(body.name, 'Department name', 80);
      const description = typeof body.description === 'string' ? body.description.trim().slice(0, 200) || null : null;
      const sortOrder = Number.isInteger(Number(body.sort_order)) ? Number(body.sort_order) : 0;
      try {
        const row = await adminRepo.createDepartment({
          establishmentId,
          name,
          description,
          sortOrder,
          now: nowFn().toISOString(),
        });
        return { ...row, is_active: row.is_active === 1 };
      } catch (err) {
        if (/UNIQUE/i.test(err?.message || '')) {
          throw new AppError(409, 'DUPLICATE_DEPARTMENT', 'A department with this name already exists.');
        }
        throw err;
      }
    },

    async updateDepartment({ id, establishmentId, body }) {
      const existing = await adminRepo.findDepartment(Number(id), establishmentId);
      if (!existing) throw new AppError(404, 'DEPARTMENT_NOT_FOUND', 'Department not found.');
      try {
        const updated = await adminRepo.updateDepartment({
          id: existing.id,
          establishmentId,
          name: body.name !== undefined ? cleanText(body.name, 'Department name', 80) : existing.name,
          description: body.description !== undefined ? (String(body.description || '').trim().slice(0, 200) || null) : existing.description,
          sortOrder: body.sort_order !== undefined ? Number.parseInt(body.sort_order, 10) || 0 : existing.sort_order,
          isActive: body.is_active !== undefined ? Boolean(body.is_active) : existing.is_active === 1,
          now: nowFn().toISOString(),
        });
        return { ...updated, is_active: updated.is_active === 1 };
      } catch (err) {
        if (/UNIQUE/i.test(err?.message || '')) {
          throw new AppError(409, 'DUPLICATE_DEPARTMENT', 'A department with this name already exists.');
        }
        throw err;
      }
    },

    async listServices(establishmentId) {
      const rows = await adminRepo.listServices(establishmentId);
      return rows.map((s) => ({
        ...s,
        is_accepting_tokens: s.is_accepting_tokens === 1,
        is_active: s.is_active === 1,
      }));
    },

    async createService({ establishmentId, departmentId, body }) {
      const dept = await adminRepo.findDepartment(Number(departmentId), establishmentId);
      if (!dept || dept.is_active !== 1) {
        throw new AppError(404, 'DEPARTMENT_NOT_FOUND', 'Active department not found in your establishment.');
      }
      const name = cleanText(body.name, 'Service name', 100);
      const tokenPrefix = cleanText(body.token_prefix, 'Token prefix', 8).toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!tokenPrefix) throw new AppError(400, 'VALIDATION_ERROR', 'Token prefix must contain letters or digits.');
      const defaultMinutes = Number.parseInt(body.default_service_minutes, 10);
      if (!Number.isInteger(defaultMinutes) || defaultMinutes <= 0 || defaultMinutes > 240) {
        throw new AppError(400, 'VALIDATION_ERROR', 'default_service_minutes must be between 1 and 240.');
      }
      const row = await adminRepo.createService({
        departmentId: dept.id,
        establishmentId,
        name,
        tokenPrefix,
        description: typeof body.description === 'string' ? body.description.trim().slice(0, 200) || null : null,
        defaultMinutes,
        accepting: body.is_accepting_tokens !== undefined ? Boolean(body.is_accepting_tokens) : true,
        now: nowFn().toISOString(),
      });
      return { ...row, is_accepting_tokens: row.is_accepting_tokens === 1, is_active: row.is_active === 1 };
    },

    async updateService({ id, establishmentId, body }) {
      const existing = await adminRepo.findService(Number(id), establishmentId);
      if (!existing) throw new AppError(404, 'SERVICE_NOT_FOUND', 'Service not found.');
      const defaultMinutes =
        body.default_service_minutes !== undefined
          ? Number.parseInt(body.default_service_minutes, 10)
          : existing.default_service_minutes;
      if (!Number.isInteger(defaultMinutes) || defaultMinutes <= 0 || defaultMinutes > 240) {
        throw new AppError(400, 'VALIDATION_ERROR', 'default_service_minutes must be between 1 and 240.');
      }
      const tokenPrefix =
        body.token_prefix !== undefined
          ? cleanText(body.token_prefix, 'Token prefix', 8).toUpperCase().replace(/[^A-Z0-9]/g, '')
          : existing.token_prefix;
      const updated = await adminRepo.updateService({
        id: existing.id,
        establishmentId,
        name: body.name !== undefined ? cleanText(body.name, 'Service name', 100) : existing.name,
        tokenPrefix: tokenPrefix || existing.token_prefix,
        description: body.description !== undefined ? (String(body.description || '').trim().slice(0, 200) || null) : existing.description,
        defaultMinutes,
        accepting: body.is_accepting_tokens !== undefined ? Boolean(body.is_accepting_tokens) : existing.is_accepting_tokens === 1,
        isActive: body.is_active !== undefined ? Boolean(body.is_active) : existing.is_active === 1,
        now: nowFn().toISOString(),
      });
      return { ...updated, is_accepting_tokens: updated.is_accepting_tokens === 1, is_active: updated.is_active === 1 };
    },

    async listCounters(establishmentId) {
      const rows = await adminRepo.listCounters(establishmentId);
      return rows.map((c) => ({ ...c, is_active: c.is_active === 1 }));
    },

    async createCounter({ serviceId, establishmentId, body }) {
      const svc = await adminRepo.findService(Number(serviceId), establishmentId);
      if (!svc || svc.is_active !== 1) throw new AppError(404, 'SERVICE_NOT_FOUND', 'Active service not found.');
      const label = cleanText(body.label, 'Counter label', 50);
      const row = await adminRepo.createCounter({
        serviceId: svc.id,
        establishmentId,
        assignedUserId: null,
        label,
        now: nowFn().toISOString(),
      });
      return { ...row, is_active: row.is_active === 1 };
    },

    async updateCounter({ id, establishmentId, body }) {
      const existing = await adminRepo.findCounter(Number(id), establishmentId);
      if (!existing) throw new AppError(404, 'COUNTER_NOT_FOUND', 'Counter not found.');
      const status = body.status !== undefined ? String(body.status) : existing.status;
      if (!['ACTIVE', 'PAUSED', 'CLOSED'].includes(status)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'status must be ACTIVE, PAUSED, or CLOSED.');
      }
      const updated = await adminRepo.updateCounter({
        id: existing.id,
        establishmentId,
        label: body.label !== undefined ? cleanText(body.label, 'Counter label', 50) : existing.label,
        status,
        assignedUserId: existing.assigned_user_id,
        isActive: body.is_active !== undefined ? Boolean(body.is_active) : existing.is_active === 1,
        now: nowFn().toISOString(),
      });
      return { ...updated, is_active: updated.is_active === 1 };
    },

    async listStaff(establishmentId) {
      const rows = await adminRepo.listStaff(establishmentId);
      return rows.map((u) => ({ ...u, is_active: u.is_active === 1 }));
    },

    async createStaff({ establishmentId, body }) {
      const fullName = cleanText(body.full_name, 'Full name', 80);
      const email = cleanText(body.email, 'Email', 120).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Please provide a valid email address.');
      }
      const password = typeof body.password === 'string' ? body.password : '';
      if (password.length < 8 || password.length > 128) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Password must be between 8 and 128 characters long.');
      }
      const role = body.role === 'ADMIN' ? 'ADMIN' : 'STAFF';
      const passwordHash = await hashPassword(password);
      try {
        const created = await userRepo.create({
          publicId: `usr_${crypto.randomUUID()}`,
          establishmentId,
          fullName,
          email,
          passwordHash,
          role,
          isActive: 1,
          now: nowFn().toISOString(),
        });
        return {
          public_id: created.public_id,
          full_name: created.full_name,
          email: created.email,
          role: created.role,
          is_active: created.is_active === 1,
        };
      } catch (err) {
        if (/UNIQUE/i.test(err?.message || '')) {
          throw new AppError(409, 'DUPLICATE_EMAIL', 'An account with this email already exists.');
        }
        throw err;
      }
    },

    async updateStaff({ publicId, establishmentId, body, currentAdminId }) {
      const existing = await adminRepo.findStaffByPublicId(publicId, establishmentId);
      if (!existing) throw new AppError(404, 'USER_NOT_FOUND', 'Staff member not found in your establishment.');
      const nextActive = body.is_active !== undefined ? Boolean(body.is_active) : existing.is_active === 1;
      const nextRole = body.role !== undefined ? String(body.role) : existing.role;
      if (!['STAFF', 'ADMIN'].includes(nextRole)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'role must be STAFF or ADMIN.');
      }
      if (existing.id === currentAdminId && (!nextActive || nextRole !== 'ADMIN')) {
        throw new AppError(409, 'SELF_LOCKOUT_PREVENTED', 'You cannot deactivate or demote your own admin account.');
      }
      const fullName = body.full_name !== undefined ? cleanText(body.full_name, 'Full name', 80) : existing.full_name;
      await adminRepo.updateStaff({
        id: existing.id,
        establishmentId,
        fullName,
        role: nextRole,
        isActive: nextActive,
        now: nowFn().toISOString(),
      });
      if (!nextActive && sessionRepo) {
        await sessionRepo.deleteAllForUser(existing.id);
      }
      return {
        public_id: existing.public_id,
        full_name: fullName,
        email: existing.email,
        role: nextRole,
        is_active: nextActive,
      };
    },

    async getSettings(establishmentId) {
      return serviceRepo.getEffectiveSettings(establishmentId, null);
    },

    async updateSettings({ establishmentId, body }) {
      const cur = await serviceRepo.getEffectiveSettings(establishmentId, null);
      const minSpread = Number.parseInt(body.min_window_spread_minutes ?? cur.min_window_spread_minutes, 10);
      const maxSpread = Number.parseInt(body.max_window_spread_minutes ?? cur.max_window_spread_minutes, 10);
      if (!Number.isInteger(minSpread) || minSpread < 5 || !Number.isInteger(maxSpread) || maxSpread < minSpread || maxSpread > 120) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Window spread bounds must satisfy 5 <= min <= max <= 120.');
      }
      const defaultBuf = Number.parseInt(body.default_travel_buffer_minutes ?? cur.default_travel_buffer_minutes, 10);
      const maxBuf = Number.parseInt(body.max_travel_buffer_minutes ?? cur.max_travel_buffer_minutes, 10);
      if (!Number.isInteger(defaultBuf) || defaultBuf < 0 || !Number.isInteger(maxBuf) || maxBuf < defaultBuf || maxBuf > 180) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Travel buffer bounds must satisfy 0 <= default <= max <= 180.');
      }
      const policy = body.missed_turn_policy ?? cur.missed_turn_policy;
      if (!VALID_MISSED_POLICIES.has(policy)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid missed_turn_policy.');
      }

      const next = {
        min_window_spread_minutes: minSpread,
        max_window_spread_minutes: maxSpread,
        rolling_sample_size: Math.max(5, Math.min(100, Number.parseInt(body.rolling_sample_size ?? cur.rolling_sample_size, 10) || 20)),
        default_travel_buffer_minutes: defaultBuf,
        max_travel_buffer_minutes: maxBuf,
        delay_alert_threshold_minutes: Math.max(5, Math.min(60, Number.parseInt(body.delay_alert_threshold_minutes ?? cur.delay_alert_threshold_minutes, 10) || 10)),
        return_alert_lead_minutes: Math.max(0, Math.min(60, Number.parseInt(body.return_alert_lead_minutes ?? cur.return_alert_lead_minutes, 10) || 10)),
        grace_period_minutes: Math.max(1, Math.min(60, Number.parseInt(body.grace_period_minutes ?? cur.grace_period_minutes, 10) || 10)),
        missed_turn_policy: policy,
        requeue_offset_positions: Math.max(1, Math.min(20, Number.parseInt(body.requeue_offset_positions ?? cur.requeue_offset_positions, 10) || 3)),
        max_missed_turns: Math.max(1, Math.min(10, Number.parseInt(body.max_missed_turns ?? cur.max_missed_turns, 10) || 2)),
        prefer_verified_on_call: body.prefer_verified_on_call !== undefined ? Boolean(body.prefer_verified_on_call) : cur.prefer_verified_on_call === 1,
      };
      await adminRepo.upsertDefaultSettings(establishmentId, next, nowFn().toISOString());
      return serviceRepo.getEffectiveSettings(establishmentId, null);
    },

    async getAnalyticsSummary({ establishmentId, fromDate, toDate }) {
      const today = nowFn().toISOString().slice(0, 10);
      const from = /^\d{4}-\d{2}-\d{2}$/.test(fromDate || '') ? fromDate : '2000-01-01';
      const to = /^\d{4}-\d{2}-\d{2}$/.test(toDate || '') ? toDate : today;
      const { base, dur, prio } = await adminRepo.getSummaryAnalytics({ establishmentId, fromDate: from, toDate: to });
      const totalIssued = Number(base?.total_issued || 0);
      const completed = Number(base?.completed_count || 0);
      const cancelled = Number(base?.cancelled_count || 0);
      const absentMissed = Number(base?.absent_missed_count || 0);

      return {
        from_date: from,
        to_date: to,
        total_issued: totalIssued,
        completed_count: completed,
        cancelled_count: cancelled,
        absent_missed_count: absentMissed,
        absent_missed_rate_pct: pct(absentMissed, totalIssued),
        verified_before_call_pct: pct(Number(base?.verified_before_call_count || 0), Number(base?.called_total_count || 0)),
        return_window_hit_rate_pct: pct(Number(base?.accuracy_hit_count || 0), Number(base?.accuracy_sample_count || 0)),
        average_service_minutes: dur?.avg_seconds ? Number((dur.avg_seconds / 60).toFixed(1)) : null,
        duration_sample_count: Number(dur?.sample_count || 0),
        priority_override_count: Number(prio?.count || 0),
      };
    },

    async getPeakHours({ establishmentId, fromDate, toDate }) {
      const today = nowFn().toISOString().slice(0, 10);
      const from = /^\d{4}-\d{2}-\d{2}$/.test(fromDate || '') ? fromDate : '2000-01-01';
      const to = /^\d{4}-\d{2}-\d{2}$/.test(toDate || '') ? toDate : today;
      return adminRepo.getPeakHours({ establishmentId, fromDate: from, toDate: to });
    },

    async getPriorityAudit({ establishmentId, limit }) {
      const parsed = Number.parseInt(limit, 10);
      const safeLimit = Number.isInteger(parsed) ? Math.max(1, Math.min(200, parsed)) : 50;
      return adminRepo.getPriorityAudit({ establishmentId, limit: safeLimit });
    },
  };
}
