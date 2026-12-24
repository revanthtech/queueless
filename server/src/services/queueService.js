import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { runInTransaction } from '../db/client.js';
import { computeInitialReturnWindow, formatServiceDate } from '../utils/returnWindow.js';

const VERIFIABLE_STATUSES = new Set(['WAITING', 'NOTIFIED', 'DELAYED', 'ABSENT', 'REQUEUED']);

function validateTrackingTokenFormat(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!/^trk_[a-zA-Z0-9_-]{20,80}$/.test(trimmed)) {
    return '';
  }
  return trimmed;
}

function formatTokenCode(prefix, sequenceNumber) {
  const safePrefix = String(prefix || 'TKN').trim().toUpperCase();
  return `${safePrefix}-${String(sequenceNumber).padStart(3, '0')}`;
}

function sanitizeCustomerName(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  return cleaned.slice(0, 40);
}

function normalizeIdempotencyKey(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length < 8 || trimmed.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    throw new AppError(400, 'INVALID_IDEMPOTENCY_KEY', 'Invalid idempotency_key format.');
  }
  return trimmed;
}

export function createQueueService({
  db,
  qrService,
  serviceRepo,
  tokenRepo,
  realtimeEmitter = null,
  nowFn = () => new Date(),
}) {
  function buildCustomerTokenDto(row) {
    const tokensAhead = ['WAITING', 'NOTIFIED', 'ARRIVED_VERIFIED', 'DELAYED', 'REQUEUED'].includes(row.status)
      ? tokenRepo.countWaitingAhead({
          serviceId: row.service_id,
          serviceDate: row.service_date,
          priorityLevel: row.priority_level,
          queueOrderKey: row.queue_order_key,
        })
      : 0;
    const currentlyServingCodes = tokenRepo.getCurrentlyServingCodes(row.service_id, row.service_date);
    const activeCounters = serviceRepo.countActiveCounters(row.service_id);
    const notifications = tokenRepo.listNotifications(row.id);

    return {
      token_code: row.token_code,
      tracking_token: row.tracking_token,
      status: row.status,
      priority_level: row.priority_level,
      establishment_name: row.establishment_name,
      establishment_category: row.establishment_category,
      department_name: row.department_name,
      service_name: row.service_name,
      customer_name: row.customer_name,
      tokens_ahead: tokensAhead,
      currently_serving_codes: currentlyServingCodes,
      active_counters: activeCounters,
      counter_label: row.counter_label || null,
      travel_time_buffer_minutes: row.travel_time_buffer_minutes,
      estimated_return_window_start: row.estimated_return_window_start,
      estimated_return_window_end: row.estimated_return_window_end,
      recommended_return_prompt_at: row.recommended_return_prompt_at,
      prediction_note:
        activeCounters > 0
          ? 'Estimated window only; times may shift based on live queue conditions.'
          : 'No active counters right now. Estimated window will update once service resumes.',
      last_prediction_updated_at: row.last_prediction_updated_at,
      arrival_verified_at: row.arrival_verified_at,
      registration_qr_label: row.registration_qr_label || null,
      created_at: row.created_at,
      notifications,
    };
  }

  return {
    /**
     * Issues a digital queue token after strictly validating a REGISTRATION QR code.
     * Prevents duplicate issuance via idempotency_key and atomic daily_token_sequences.
     */
    registerToken({ qrToken, serviceId, customerName, travelTimeBufferMinutes, idempotencyKey }) {
      const qr = qrService.validateQrToken({
        rawToken: qrToken,
        expectedType: 'REGISTRATION',
      });

      const normalizedIdemp = normalizeIdempotencyKey(idempotencyKey);
      const parsedServiceId = Number(serviceId);
      if (!Number.isInteger(parsedServiceId) || parsedServiceId <= 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'A valid service_id is required.');
      }

      const service = serviceRepo.findWithScopeById(parsedServiceId);
      if (!service || service.is_active !== 1 || service.department_is_active !== 1) {
        throw new AppError(404, 'SERVICE_NOT_FOUND', 'The selected service could not be found.');
      }

      if (service.establishment_id !== qr.establishment_id) {
        throw new AppError(
          403,
          'SERVICE_ESTABLISHMENT_MISMATCH',
          'Selected service does not belong to the scanned establishment.',
        );
      }

      if (qr.department_id && service.department_id !== qr.department_id) {
        throw new AppError(403, 'QR_SCOPE_MISMATCH', 'This QR code is restricted to a different department.');
      }

      if (qr.service_id && service.id !== qr.service_id) {
        throw new AppError(403, 'QR_SCOPE_MISMATCH', 'This QR code is restricted to a different service.');
      }

      if (service.is_accepting_tokens !== 1) {
        throw new AppError(
          409,
          'SERVICE_PAUSED',
          'This service is temporarily not accepting new tokens. Please choose another service or check with staff.',
        );
      }

      const settings = serviceRepo.getEffectiveSettings(qr.establishment_id, service.id);
      const maxBuffer = settings.max_travel_buffer_minutes ?? 60;
      const defaultBuffer = settings.default_travel_buffer_minutes ?? 10;
      const parsedBuffer =
        travelTimeBufferMinutes === undefined || travelTimeBufferMinutes === null || travelTimeBufferMinutes === ''
          ? defaultBuffer
          : Number.parseInt(travelTimeBufferMinutes, 10);
      const safeBuffer = Number.isInteger(parsedBuffer)
        ? Math.max(0, Math.min(maxBuffer, parsedBuffer))
        : defaultBuffer;

      const safeName = sanitizeCustomerName(customerName);
      const now = nowFn();
      const nowIso = now.toISOString();
      const serviceDate = formatServiceDate(now, service.timezone);

      const outcome = runInTransaction(db, () => {
        // Deduplicate retries / double-clicks safely inside the same transaction
        if (normalizedIdemp) {
          const existing = tokenRepo.findByIdempotencyKey(normalizedIdemp);
          if (existing) {
            return { row: existing, duplicate: true };
          }
        }

        const tokensAhead = tokenRepo.countActiveWaiting(service.id, serviceDate);
        const activeCounters = serviceRepo.countActiveCounters(service.id);
        const seq = tokenRepo.nextDailySequence(service.id, serviceDate);
        const tokenCode = formatTokenCode(service.token_prefix, seq);
        const publicId = `tok_${crypto.randomUUID()}`;
        const trackingToken = `trk_${crypto.randomBytes(24).toString('base64url')}`;

        const prediction = computeInitialReturnWindow({
          now,
          tokensAhead,
          activeCounters,
          defaultServiceMinutes: service.default_service_minutes,
          currentDelayMinutes: service.current_delay_minutes,
          travelTimeBufferMinutes: safeBuffer,
          settings,
        });

        const tokenId = tokenRepo.insertToken({
          publicId,
          trackingToken,
          idempotencyKey: normalizedIdemp,
          establishmentId: qr.establishment_id,
          serviceId: service.id,
          registrationQrId: qr.id,
          serviceDate,
          sequenceNumber: seq,
          tokenCode,
          customerName: safeName,
          source: 'QR_SELF',
          queueOrderKey: seq,
          travelTimeBufferMinutes: safeBuffer,
          windowStart: prediction.estimatedReturnWindowStart,
          windowEnd: prediction.estimatedReturnWindowEnd,
          promptAt: prediction.recommendedReturnPromptAt,
          now: nowIso,
        });

        tokenRepo.insertHistory({
          tokenId,
          fromStatus: null,
          toStatus: 'WAITING',
          actorType: 'CUSTOMER',
          reason: 'QR self-registration',
          metadata: { qr_label: qr.label },
          now: nowIso,
        });

        tokenRepo.insertNotification({
          tokenId,
          type: 'TOKEN_ISSUED',
          title: `Token ${tokenCode} issued`,
          message:
            prediction.isPaused
              ? 'Your token is saved. No counters are active right now; we will update your estimated return window once service resumes.'
              : 'You are free to wait outside the lobby. Watch your estimated return window and scan the Arrival QR at the desk when you return.',
          now: nowIso,
        });

        const created = tokenRepo.findByTrackingToken(trackingToken);
        return {
          row: created,
          duplicate: false,
          notification: {
            notification_type: 'TOKEN_ISSUED',
            title: `Token ${tokenCode} issued`,
            message: prediction.isPaused
              ? 'Your token is saved. No counters are active right now; we will update your estimated return window once service resumes.'
              : 'You are free to wait outside the lobby. Watch your estimated return window and scan the Arrival QR at the desk when you return.',
            created_at: nowIso,
          },
        };
      });

      // Emit real-time updates ONLY after SQLite transaction has committed
      if (!outcome.duplicate && realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({
          trackingToken: outcome.row.tracking_token,
          action: 'TOKEN_ISSUED',
          notification: outcome.notification,
        });
      }

      return {
        token: buildCustomerTokenDto(outcome.row),
        duplicate: outcome.duplicate,
      };
    },

    buildCustomerTokenDto,

    getCustomerToken(rawTrackingToken) {
      const trackingToken = validateTrackingTokenFormat(rawTrackingToken);
      if (!trackingToken) {
        throw new AppError(400, 'INVALID_TRACKING_TOKEN', 'Tracking link format is not valid.');
      }
      const row = tokenRepo.findByTrackingToken(trackingToken);
      if (!row) {
        throw new AppError(404, 'TOKEN_NOT_FOUND', 'We could not find a token matching this link.');
      }
      return buildCustomerTokenDto(row);
    },

    /**
     * Authoritative second-QR physical arrival verification.
     * Enforces ARRIVAL_VERIFICATION QR type, same establishment, active QR, and verifiable token status.
     */
    verifyArrival({ rawTrackingToken, qrToken }) {
      const trackingToken = validateTrackingTokenFormat(rawTrackingToken);
      if (!trackingToken) {
        throw new AppError(400, 'INVALID_TRACKING_TOKEN', 'Tracking link format is not valid.');
      }

      const row = tokenRepo.findByTrackingToken(trackingToken);
      if (!row) {
        throw new AppError(404, 'TOKEN_NOT_FOUND', 'We could not find a token matching this link.');
      }

      // Always validate QR server-side against ARRIVAL_VERIFICATION AND token's establishment
      const arrivalQr = qrService.validateQrToken({
        rawToken: qrToken,
        expectedType: 'ARRIVAL_VERIFICATION',
        expectedEstablishmentId: row.establishment_id,
      });

      // Safe idempotent re-scan if already verified
      if (row.status === 'ARRIVED_VERIFIED') {
        return {
          token_code: row.token_code,
          status: row.status,
          arrival_verified_at: row.arrival_verified_at,
          already_verified: true,
          message: 'Your arrival is already verified. Please stay nearby; staff will call you when ready.',
        };
      }

      if (!VERIFIABLE_STATUSES.has(row.status)) {
        throw new AppError(
          409,
          'INVALID_STATUS_TRANSITION',
          `Token ${row.token_code} is currently ${row.status.toLowerCase().replace('_', ' ')} and cannot be checked in.`,
        );
      }

      const nowIso = nowFn().toISOString();
      const updated = runInTransaction(db, () => {
        tokenRepo.markArrivalVerified({
          tokenId: row.id,
          arrivalQrId: arrivalQr.id,
          verifiedAt: nowIso,
        });
        tokenRepo.insertHistory({
          tokenId: row.id,
          fromStatus: row.status,
          toStatus: 'ARRIVED_VERIFIED',
          actorType: 'CUSTOMER',
          reason: 'Arrival verification QR scanned',
          metadata: { qr_label: arrivalQr.label },
          now: nowIso,
        });
        tokenRepo.insertNotification({
          tokenId: row.id,
          type: 'ARRIVAL_VERIFIED',
          title: 'Arrival verified',
          message: 'You are checked in at the venue. Please stay nearby; staff will call your token when ready.',
          now: nowIso,
        });
        return tokenRepo.findByTrackingToken(trackingToken);
      });

      // Emit real-time updates ONLY after SQLite transaction has committed
      if (realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({
          trackingToken: updated.tracking_token,
          action: 'ARRIVAL_VERIFIED',
          notification: {
            notification_type: 'ARRIVAL_VERIFIED',
            title: 'Arrival verified',
            message: 'You are checked in at the venue. Please stay nearby; staff will call your token when ready.',
            created_at: nowIso,
          },
        });
      }

      return {
        token_code: updated.token_code,
        status: updated.status,
        arrival_verified_at: updated.arrival_verified_at,
        already_verified: false,
        message: 'Your arrival is verified. Please stay nearby; staff will call you when ready.',
      };
    },
  };
}
