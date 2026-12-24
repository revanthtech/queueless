import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { AppError } from '../utils/AppError.js';
import { runInTransaction } from '../db/client.js';
import { createQrRepository } from '../repositories/qrRepository.js';
import { computeInitialReturnWindow, formatServiceDate } from '../utils/returnWindow.js';

const VALID_QR_TYPES = new Set(['REGISTRATION', 'ARRIVAL_VERIFICATION']);

function generateOpaqueQrToken(qrType) {
  const prefix = qrType === 'REGISTRATION' ? 'reg' : 'arr';
  return `${prefix}_${crypto.randomBytes(18).toString('base64url')}`;
}

export function normalizeQrTokenInput(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      const segments = parsed.pathname.split('/').filter(Boolean);
      return segments[segments.length - 1] || '';
    } catch {
      return '';
    }
  }
  return trimmed;
}

export function createQrService({ config, db, qrRepo, serviceRepo, nowFn = () => new Date() }) {
  function buildQrUrl(qrType, qrToken) {
    const segment = qrType === 'REGISTRATION' ? 'register' : 'verify-arrival';
    return `${config.appPublicUrl}/${segment}/${encodeURIComponent(qrToken)}`;
  }

  async function renderQrImages(url, format = 'both') {
    const output = {};
    if (format === 'svg' || format === 'both') {
      output.svg = await QRCode.toString(url, {
        type: 'svg',
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 280,
      });
    }
    if (format === 'data_url' || format === 'both') {
      output.data_url = await QRCode.toDataURL(url, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 280,
      });
    }
    return output;
  }

  function formatAdminQrDto(row, images = undefined) {
    const url = buildQrUrl(row.qr_type, row.qr_token);
    const dto = {
      id: row.id,
      qr_token: row.qr_token,
      qr_type: row.qr_type,
      label: row.label,
      department_id: row.department_id,
      service_id: row.service_id,
      is_active: row.is_active === 1,
      expires_at: row.expires_at,
      created_at: row.created_at,
      qr_url: url,
    };
    if (images) {
      Object.assign(dto, images);
    }
    return dto;
  }

  /**
   * Authoritative server-side QR validator shared by Registration and Arrival Verification flows.
   */
  async function validateQrToken({ rawToken, expectedType, expectedEstablishmentId = null }) {
    const qrToken = normalizeQrTokenInput(rawToken);
    if (!qrToken || qrToken.length < 10 || qrToken.length > 120 || !/^[a-zA-Z0-9_-]+$/.test(qrToken)) {
      throw new AppError(400, 'INVALID_QR_TOKEN', 'This QR code format is not recognized.');
    }

    const record = await qrRepo.findByToken(qrToken);
    if (!record) {
      throw new AppError(404, 'QR_NOT_FOUND', 'This QR code is not valid or could not be found.');
    }

    if (record.is_active !== 1) {
      throw new AppError(
        410,
        'QR_REVOKED',
        'This QR code is no longer active. Please scan the latest QR code displayed at the desk.',
      );
    }

    const nowIso = nowFn().toISOString();
    if (record.expires_at && record.expires_at <= nowIso) {
      throw new AppError(
        410,
        'QR_EXPIRED',
        'This QR code has expired. Please scan the updated QR code or ask staff for help.',
      );
    }

    if (record.establishment_is_active !== 1) {
      throw new AppError(
        403,
        'ESTABLISHMENT_INACTIVE',
        'This establishment is currently not accepting queue activity.',
      );
    }

    if (expectedType && record.qr_type !== expectedType) {
      const message =
        expectedType === 'REGISTRATION'
          ? 'This is an arrival verification QR code. Please scan the entrance registration QR code to join a queue.'
          : 'This is a registration QR code. Please scan the arrival verification QR code at the check-in desk.';
      throw new AppError(400, 'INVALID_QR_TYPE', message);
    }

    if (expectedEstablishmentId !== null && record.establishment_id !== expectedEstablishmentId) {
      throw new AppError(
        403,
        'QR_ESTABLISHMENT_MISMATCH',
        'This QR code belongs to a different establishment. Please scan the arrival QR code at your registered venue.',
      );
    }

    return record;
  }

  return {
    validateQrToken,
    buildQrUrl,

    async getRegistrationPayload(rawToken) {
      const qr = await validateQrToken({ rawToken, expectedType: 'REGISTRATION' });
      const now = nowFn();
      const serviceDate = formatServiceDate(now, qr.establishment_timezone);
      const rows = await serviceRepo.listActiveByEstablishment(qr.establishment_id, serviceDate);
      const filteredRows = rows.filter((row) => {
        if (qr.service_id) return row.service_id === qr.service_id;
        if (qr.department_id) return row.department_id === qr.department_id;
        return true;
      });

      const departmentsMap = new Map();
      for (const row of filteredRows) {
        if (!departmentsMap.has(row.department_id)) {
          departmentsMap.set(row.department_id, {
            id: row.department_id,
            name: row.department_name,
            description: row.department_description,
            services: [],
          });
        }
        const settings = await serviceRepo.getEffectiveSettings(qr.establishment_id, row.service_id);
        const window = computeInitialReturnWindow({
          now,
          tokensAhead: row.waiting_count,
          activeCounters: row.active_counters,
          defaultServiceMinutes: row.default_service_minutes,
          currentDelayMinutes: row.current_delay_minutes,
          travelTimeBufferMinutes: 0,
          settings,
        });

        departmentsMap.get(row.department_id).services.push({
          id: row.service_id,
          name: row.service_name,
          description: row.service_description,
          waiting_count: row.waiting_count,
          active_counters: row.active_counters,
          is_accepting_tokens: row.is_accepting_tokens === 1,
          current_delay_minutes: row.current_delay_minutes,
          delay_reason: row.delay_reason,
          default_travel_buffer_minutes: settings.default_travel_buffer_minutes,
          max_travel_buffer_minutes: settings.max_travel_buffer_minutes,
          estimated_wait_range: window.waitRangeLabel,
          estimated_return_window_start: window.estimatedReturnWindowStart,
          estimated_return_window_end: window.estimatedReturnWindowEnd,
          prediction_note: window.predictionNote,
        });
      }

      return {
        qr_token: qr.qr_token,
        qr_type: qr.qr_type,
        checkpoint_label: qr.label,
        establishment: {
          public_id: qr.establishment_public_id,
          name: qr.establishment_name,
          category: qr.establishment_category,
          timezone: qr.establishment_timezone,
        },
        departments: Array.from(departmentsMap.values()),
      };
    },

    async listAdminQrCodes({ establishmentId, includeImages = false, format = 'both' }) {
      const rows = await qrRepo.listByEstablishment(establishmentId);
      if (!includeImages) {
        return rows.map((row) => formatAdminQrDto(row));
      }
      const results = [];
      for (const row of rows) {
        const images = await renderQrImages(buildQrUrl(row.qr_type, row.qr_token), format);
        results.push(formatAdminQrDto(row, images));
      }
      return results;
    },

    async createAdminQrCode({ establishmentId, createdByUserId, qrType, label, departmentId, serviceId, expiresAt, format = 'both' }) {
      if (!VALID_QR_TYPES.has(qrType)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'qr_type must be REGISTRATION or ARRIVAL_VERIFICATION.');
      }
      const cleanLabel = typeof label === 'string' ? label.trim() : '';
      if (!cleanLabel || cleanLabel.length > 100) {
        throw new AppError(400, 'VALIDATION_ERROR', 'A label (1–100 characters) is required.');
      }

      let resolvedDeptId = departmentId ? Number(departmentId) : null;
      const resolvedServiceId = serviceId ? Number(serviceId) : null;
      if (resolvedDeptId !== null && !(await serviceRepo.findDepartmentInEstablishment(resolvedDeptId, establishmentId))) {
        throw new AppError(400, 'INVALID_DEPARTMENT', 'Department does not belong to your establishment.');
      }
      if (resolvedServiceId !== null) {
        const svc = await serviceRepo.findWithScopeById(resolvedServiceId);
        if (!svc || svc.establishment_id !== establishmentId) {
          throw new AppError(400, 'INVALID_SERVICE', 'Service does not belong to your establishment.');
        }
        resolvedDeptId = resolvedDeptId ?? svc.department_id;
      }

      let normalizedExpiry = null;
      if (expiresAt) {
        const d = new Date(expiresAt);
        if (Number.isNaN(d.getTime()) || d.getTime() <= nowFn().getTime()) {
          throw new AppError(400, 'INVALID_EXPIRY', 'expires_at must be a valid future ISO timestamp.');
        }
        normalizedExpiry = d.toISOString();
      }

      const row = await qrRepo.create({
        establishmentId,
        departmentId: resolvedDeptId,
        serviceId: resolvedServiceId,
        qrToken: generateOpaqueQrToken(qrType),
        qrType,
        label: cleanLabel,
        expiresAt: normalizedExpiry,
        createdByUserId,
        now: nowFn().toISOString(),
      });

      const images = await renderQrImages(buildQrUrl(row.qr_type, row.qr_token), format);
      return formatAdminQrDto(row, images);
    },

    async rotateAdminQrCode({ id, establishmentId, createdByUserId, format = 'both' }) {
      const targetId = Number(id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        throw new AppError(400, 'INVALID_QR_ID', 'Invalid QR code identifier.');
      }

      const created = await runInTransaction(db, async (tx) => {
        const txQrRepo = createQrRepository(tx);
        const existing = await txQrRepo.findScopedById(targetId, establishmentId);
        if (!existing) {
          throw new AppError(404, 'QR_NOT_FOUND', 'QR code not found in your establishment.');
        }
        await txQrRepo.revoke(existing.id, establishmentId);
        return txQrRepo.create({
          establishmentId,
          departmentId: existing.department_id,
          serviceId: existing.service_id,
          qrToken: generateOpaqueQrToken(existing.qr_type),
          qrType: existing.qr_type,
          label: existing.label,
          expiresAt: existing.expires_at,
          createdByUserId,
          now: nowFn().toISOString(),
        });
      });

      const images = await renderQrImages(buildQrUrl(created.qr_type, created.qr_token), format);
      return formatAdminQrDto(created, images);
    },

    async revokeAdminQrCode({ id, establishmentId }) {
      const targetId = Number(id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        throw new AppError(400, 'INVALID_QR_ID', 'Invalid QR code identifier.');
      }
      const existing = await qrRepo.findScopedById(targetId, establishmentId);
      if (!existing) {
        throw new AppError(404, 'QR_NOT_FOUND', 'QR code not found in your establishment.');
      }
      await qrRepo.revoke(targetId, establishmentId);
      return formatAdminQrDto({ ...existing, is_active: 0 });
    },
  };
}
