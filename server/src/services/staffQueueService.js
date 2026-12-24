import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { runInTransaction } from '../db/client.js';
import { formatServiceDate } from '../utils/returnWindow.js';
import { isDurationSampleOutlier } from './predictionService.js';

const VERIFIABLE_STATUSES = new Set(['WAITING', 'NOTIFIED', 'DELAYED', 'ABSENT', 'REQUEUED']);
const CALLABLE_STATUSES = new Set(['ARRIVED_VERIFIED', 'WAITING', 'NOTIFIED', 'DELAYED', 'REQUEUED']);

function sanitizeReason(raw, label = 'reason') {
  const clean = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!clean || clean.length < 3 || clean.length > 200) {
    throw new AppError(400, 'VALIDATION_ERROR', `A clear ${label} (3–200 characters) is required.`);
  }
  return clean;
}

/**
 * Staff queue operations & P7-03 audited manual arrival-verification override.
 * Reuses existing repositories, queueService prediction recalculation, and post-commit Socket.IO emitters.
 */
export function createStaffQueueService({
  db,
  staffRepo,
  serviceRepo,
  tokenRepo,
  predictionRepo,
  queueService,
  realtimeEmitter = null,
  nowFn = () => new Date(),
}) {
  function broadcastUpdates(emitList = []) {
    if (!realtimeEmitter) return;
    for (const evt of emitList) {
      realtimeEmitter.emitTokenMutation(evt);
    }
  }

  function resolveScopedService(serviceId, establishmentId) {
    const id = Number(serviceId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Valid serviceId is required.');
    }
    const service = serviceRepo.findWithScopeById(id);
    if (!service || service.is_active !== 1) {
      throw new AppError(404, 'SERVICE_NOT_FOUND', 'Service could not be found.');
    }
    if (service.establishment_id !== establishmentId) {
      throw new AppError(403, 'ESTABLISHMENT_SCOPE_DENIED', 'Access is restricted to your assigned establishment.');
    }
    return service;
  }

  function resolveScopedCounter(counterId, establishmentId, expectedServiceId = null) {
    if (counterId === undefined || counterId === null || counterId === '') return null;
    const id = Number(counterId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Valid counter_id is required.');
    }
    const counter = staffRepo.findCounterScoped(id, establishmentId);
    if (!counter) {
      throw new AppError(404, 'COUNTER_NOT_FOUND', 'Counter not found in your establishment.');
    }
    if (expectedServiceId !== null && counter.service_id !== expectedServiceId) {
      throw new AppError(400, 'COUNTER_SERVICE_MISMATCH', 'Counter does not belong to the selected service.');
    }
    return counter;
  }

  return {
    getOverview({ establishmentId }) {
      const now = nowFn();
      const serviceList = staffRepo.listServices(establishmentId, formatServiceDate(now, 'UTC'));
      const counters = staffRepo.listCounters(establishmentId);

      // Recompute waiting/verified counts per each service's establishment timezone accurately
      const enriched = serviceList.map((svc) => {
        const scope = serviceRepo.findWithScopeById(svc.id);
        const serviceDate = formatServiceDate(now, scope?.timezone || 'UTC');
        const rows = staffRepo.listQueueTokens(svc.id, serviceDate);
        return {
          ...svc,
          is_accepting_tokens: svc.is_accepting_tokens === 1,
          waiting_count: rows.filter((r) => ['WAITING', 'NOTIFIED', 'ARRIVED_VERIFIED', 'DELAYED', 'REQUEUED'].includes(r.status)).length,
          verified_count: rows.filter((r) => r.status === 'ARRIVED_VERIFIED').length,
          active_now_count: rows.filter((r) => r.status === 'CALLED' || r.status === 'IN_SERVICE').length,
          absent_count: rows.filter((r) => r.status === 'ABSENT').length,
          counters: counters.filter((c) => c.service_id === svc.id),
        };
      });

      return { services: enriched, counters };
    },

    getServiceQueue({ serviceId, establishmentId }) {
      const service = resolveScopedService(serviceId, establishmentId);
      const now = nowFn();
      const serviceDate = formatServiceDate(now, service.timezone);
      const settings = serviceRepo.getEffectiveSettings(establishmentId, service.id);
      const graceMs = (settings.grace_period_minutes ?? 10) * 60 * 1000;
      const tokens = staffRepo.listQueueTokens(service.id, serviceDate).map((t) => {
        const refTimeIso = t.called_at || t.estimated_return_window_end;
        const isOverdue =
          (t.status === 'CALLED' || t.status === 'NOTIFIED') &&
          refTimeIso &&
          now.getTime() - new Date(refTimeIso).getTime() >= graceMs;
        return {
          ...t,
          is_overdue: Boolean(isOverdue),
        };
      });
      const counters = staffRepo.listCounters(establishmentId).filter((c) => c.service_id === service.id);

      return {
        service: {
          id: service.id,
          name: service.name,
          department_name: service.department_name,
          token_prefix: service.token_prefix,
          current_delay_minutes: service.current_delay_minutes,
          delay_reason: service.delay_reason,
          is_accepting_tokens: service.is_accepting_tokens === 1,
        },
        counters,
        tokens,
      };
    },

    updateCounterStatus({ counterId, establishmentId, status, actor }) {
      if (!['ACTIVE', 'PAUSED', 'CLOSED'].includes(status)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'status must be ACTIVE, PAUSED, or CLOSED.');
      }
      const counter = resolveScopedCounter(counterId, establishmentId);
      const now = nowFn();
      const nowIso = now.toISOString();
      const serviceDate = formatServiceDate(now, counter.timezone);

      const emitList = runInTransaction(db, () => {
        const assignedUser = status === 'CLOSED' ? null : actor.id;
        staffRepo.updateCounterStatus({
          counterId: counter.id,
          status,
          assignedUserId: assignedUser,
          now: nowIso,
        });
        return queueService._recalculateInTransaction({
          serviceId: counter.service_id,
          serviceDate,
          triggerReason: 'COUNTER_STATUS_UPDATED',
        });
      });

      broadcastUpdates(emitList);
      if (realtimeEmitter && typeof realtimeEmitter.emitCounterUpdated === 'function') {
        realtimeEmitter.emitCounterUpdated({
          establishmentId,
          serviceId: counter.service_id,
          counter: {
            id: counter.id,
            label: counter.label,
            status,
            assigned_user_name: status === 'CLOSED' ? null : actor.full_name,
          },
        });
      }

      return { id: counter.id, label: counter.label, status, service_id: counter.service_id };
    },

    /**
     * P7-03: Audited manual staff arrival-verification override.
     * Follows the exact same lifecycle rules as QR arrival verification, plus mandatory reason & audit log.
     */
    manualVerifyArrival({ publicId, establishmentId, reason, actor }) {
      const cleanReason = sanitizeReason(reason, 'reason');
      const token = staffRepo.findTokenScoped(publicId, establishmentId);
      if (!token) {
        throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
      }

      if (token.status === 'ARRIVED_VERIFIED') {
        throw new AppError(409, 'ALREADY_VERIFIED', `Token ${token.token_code} is already verified.`);
      }

      if (!VERIFIABLE_STATUSES.has(token.status)) {
        throw new AppError(
          409,
          'INVALID_STATUS_TRANSITION',
          `Token ${token.token_code} is currently ${token.status.toLowerCase().replace('_', ' ')} and cannot be manually verified.`,
        );
      }

      const nowIso = nowFn().toISOString();
      runInTransaction(db, () => {
        staffRepo.setManualVerified({ tokenId: token.id, now: nowIso });
        tokenRepo.insertHistory({
          tokenId: token.id,
          fromStatus: token.status,
          toStatus: 'ARRIVED_VERIFIED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: cleanReason,
          metadata: { manual_override: true },
          now: nowIso,
        });
        tokenRepo.insertNotification({
          tokenId: token.id,
          type: 'ARRIVAL_VERIFIED',
          title: 'Arrival verified by staff',
          message: 'Desk staff has confirmed your physical arrival. Please stay nearby until called.',
          now: nowIso,
        });
      });

      if (realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({
          trackingToken: token.tracking_token,
          action: 'MANUAL_ARRIVAL_VERIFIED',
          notification: {
            notification_type: 'ARRIVAL_VERIFIED',
            title: 'Arrival verified by staff',
            message: 'Desk staff has confirmed your physical arrival. Please stay nearby until called.',
            created_at: nowIso,
          },
        });
      }

      return {
        public_id: token.public_id,
        token_code: token.token_code,
        status: 'ARRIVED_VERIFIED',
        arrival_verified_at: nowIso,
        manual_override: true,
        reason: cleanReason,
      };
    },

    callNext({ serviceId, establishmentId, counterId, actor }) {
      const service = resolveScopedService(serviceId, establishmentId);
      const counter = resolveScopedCounter(counterId, establishmentId, service.id);
      const now = nowFn();
      const nowIso = now.toISOString();
      const serviceDate = formatServiceDate(now, service.timezone);
      const settings = serviceRepo.getEffectiveSettings(establishmentId, service.id);

      const result = runInTransaction(db, () => {
        const next = staffRepo.pickNextEligible({
          serviceId: service.id,
          serviceDate,
          preferVerified: settings.prefer_verified_on_call === 1,
        });
        if (!next) {
          throw new AppError(404, 'QUEUE_EMPTY', 'No eligible waiting tokens in this queue.');
        }

        staffRepo.setCalled({
          tokenId: next.id,
          counterId: counter ? counter.id : null,
          now: nowIso,
        });
        tokenRepo.insertHistory({
          tokenId: next.id,
          fromStatus: next.status,
          toStatus: 'CALLED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: counter ? `Called next to ${counter.label}` : 'Called next by staff',
          now: nowIso,
        });
        tokenRepo.insertNotification({
          tokenId: next.id,
          type: 'TURN_CALLED',
          title: `Token ${next.token_code} called`,
          message: counter
            ? `Please proceed to ${counter.label}.`
            : 'Please proceed to the service desk.',
          now: nowIso,
        });

        const downstream = queueService._recalculateInTransaction({
          serviceId: service.id,
          serviceDate,
          triggerReason: 'TOKEN_CALLED',
        });
        return { next, downstream };
      });

      if (realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({
          trackingToken: result.next.tracking_token,
          action: 'TOKEN_CALLED',
          notification: {
            notification_type: 'TURN_CALLED',
            title: `Token ${result.next.token_code} called`,
            message: counter
              ? `Please proceed to ${counter.label}.`
              : 'Please proceed to the service desk.',
            created_at: nowIso,
          },
        });
        broadcastUpdates(result.downstream);
      }

      return {
        public_id: result.next.public_id,
        token_code: result.next.token_code,
        status: 'CALLED',
        counter_label: counter ? counter.label : null,
      };
    },

    callSpecific({ publicId, establishmentId, counterId, actor }) {
      const token = staffRepo.findTokenScoped(publicId, establishmentId);
      if (!token) {
        throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
      }
      if (!CALLABLE_STATUSES.has(token.status)) {
        throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${token.token_code} cannot be called from ${token.status}.`);
      }
      const counter = resolveScopedCounter(counterId, establishmentId, token.service_id);
      const nowIso = nowFn().toISOString();

      const downstream = runInTransaction(db, () => {
        staffRepo.setCalled({ tokenId: token.id, counterId: counter ? counter.id : null, now: nowIso });
        tokenRepo.insertHistory({
          tokenId: token.id,
          fromStatus: token.status,
          toStatus: 'CALLED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: counter ? `Called to ${counter.label}` : 'Called by staff',
          now: nowIso,
        });
        tokenRepo.insertNotification({
          tokenId: token.id,
          type: 'TURN_CALLED',
          title: `Token ${token.token_code} called`,
          message: counter ? `Please proceed to ${counter.label}.` : 'Please proceed to the service desk.',
          now: nowIso,
        });
        return queueService._recalculateInTransaction({
          serviceId: token.service_id,
          serviceDate: token.service_date,
          triggerReason: 'TOKEN_CALLED',
        });
      });

      if (realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({
          trackingToken: token.tracking_token,
          action: 'TOKEN_CALLED',
          notification: {
            notification_type: 'TURN_CALLED',
            title: `Token ${token.token_code} called`,
            message: counter ? `Please proceed to ${counter.label}.` : 'Please proceed to the service desk.',
            created_at: nowIso,
          },
        });
        broadcastUpdates(downstream);
      }

      return { public_id: token.public_id, token_code: token.token_code, status: 'CALLED', counter_label: counter ? counter.label : null };
    },

    startService({ publicId, establishmentId, actor }) {
      const token = staffRepo.findTokenScoped(publicId, establishmentId);
      if (!token) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
      if (token.status !== 'CALLED') {
        throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${token.token_code} must be CALLED before starting service.`);
      }
      const nowIso = nowFn().toISOString();
      const downstream = runInTransaction(db, () => {
        staffRepo.setInService({ tokenId: token.id, now: nowIso });
        tokenRepo.insertHistory({
          tokenId: token.id,
          fromStatus: token.status,
          toStatus: 'IN_SERVICE',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: 'Service started',
          now: nowIso,
        });
        return queueService._recalculateInTransaction({
          serviceId: token.service_id,
          serviceDate: token.service_date,
          triggerReason: 'SERVICE_STARTED',
        });
      });

      if (realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: 'SERVICE_STARTED' });
        broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status: 'IN_SERVICE' };
    },

    completeService({ publicId, establishmentId, actor }) {
      const token = staffRepo.findTokenScoped(publicId, establishmentId);
      if (!token) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
      if (token.status !== 'IN_SERVICE') {
        throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${token.token_code} must be IN_SERVICE to complete.`);
      }
      const nowIso = nowFn().toISOString();

      const downstream = runInTransaction(db, () => {
        staffRepo.setCompleted({ tokenId: token.id, now: nowIso });
        tokenRepo.insertHistory({
          tokenId: token.id,
          fromStatus: 'IN_SERVICE',
          toStatus: 'COMPLETED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: 'Service completed',
          now: nowIso,
        });

        // Record duration sample with IQR outlier filtering for dynamic predictions
        const service = serviceRepo.findWithScopeById(token.service_id);
        const startIso = token.service_started_at || token.called_at;
        if (startIso && service && predictionRepo) {
          const durationSec = Math.round((new Date(nowIso).getTime() - new Date(startIso).getTime()) / 1000);
          if (durationSec > 0) {
            const recent = predictionRepo.getRecentSamples(token.service_id, 30);
            const validExisting = recent.filter((s) => s.is_outlier !== 1).map((s) => s.duration_seconds);
            const isOutlier = isDurationSampleOutlier(durationSec, validExisting, service.default_service_minutes);
            predictionRepo.recordDurationSample({
              serviceId: token.service_id,
              tokenId: token.id,
              durationSeconds: durationSec,
              isOutlier,
              recordedAt: nowIso,
            });
          }
        }

        return queueService._recalculateInTransaction({
          serviceId: token.service_id,
          serviceDate: token.service_date,
          triggerReason: 'SERVICE_COMPLETED',
        });
      });

      if (realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: 'SERVICE_COMPLETED' });
        broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status: 'COMPLETED' };
    },

    markAbsent({ publicId, establishmentId, reason, actor }) {
      const token = staffRepo.findTokenScoped(publicId, establishmentId);
      if (!token) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
      if (!['NOTIFIED', 'CALLED', 'ARRIVED_VERIFIED', 'WAITING', 'DELAYED', 'REQUEUED'].includes(token.status)) {
        throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${token.token_code} cannot be marked absent from ${token.status}.`);
      }

      const settings = serviceRepo.getEffectiveSettings(establishmentId, token.service_id);
      const nextMissCount = token.missed_turn_count + 1;
      const autoMiss = settings.missed_turn_policy === 'MARK_MISSED' && nextMissCount >= settings.max_missed_turns;
      const targetStatus = autoMiss ? 'MISSED' : 'ABSENT';
      const note = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 160) : 'No response during call/grace period';
      const nowIso = nowFn().toISOString();

      const downstream = runInTransaction(db, () => {
        staffRepo.setAbsent({ tokenId: token.id, targetStatus, now: nowIso });
        tokenRepo.insertHistory({
          tokenId: token.id,
          fromStatus: token.status,
          toStatus: targetStatus,
          actorType: actor.role,
          actorUserId: actor.id,
          reason: note,
          now: nowIso,
        });
        tokenRepo.insertNotification({
          tokenId: token.id,
          type: autoMiss ? 'MISSED_TURN' : 'MARKED_ABSENT',
          title: autoMiss ? 'Turn missed' : 'Marked absent',
          message: autoMiss
            ? 'Maximum missed turns reached. Please register again at the desk if you still need service.'
            : 'We could not confirm you were present when called. Scan the desk Arrival QR or speak to staff about re-queueing.',
          now: nowIso,
        });
        return queueService._recalculateInTransaction({
          serviceId: token.service_id,
          serviceDate: token.service_date,
          triggerReason: targetStatus,
        });
      });

      if (realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: targetStatus });
        broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status: targetStatus, missed_turn_count: nextMissCount };
    },

    requeue({ publicId, establishmentId, actor }) {
      const token = staffRepo.findTokenScoped(publicId, establishmentId);
      if (!token) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
      if (token.status !== 'ABSENT') {
        throw new AppError(409, 'INVALID_STATUS_TRANSITION', 'Only ABSENT tokens can be re-queued.');
      }
      const settings = serviceRepo.getEffectiveSettings(establishmentId, token.service_id);
      const nowIso = nowFn().toISOString();

      if (token.missed_turn_count >= settings.max_missed_turns) {
        runInTransaction(db, () => {
          staffRepo.updateStatus({ tokenId: token.id, status: 'MISSED', now: nowIso });
          tokenRepo.insertHistory({
            tokenId: token.id,
            fromStatus: 'ABSENT',
            toStatus: 'MISSED',
            actorType: actor.role,
            actorUserId: actor.id,
            reason: 'Exceeded max missed turns',
            now: nowIso,
          });
          tokenRepo.insertNotification({
            tokenId: token.id,
            type: 'MISSED_TURN',
            title: 'Turn missed',
            message: 'Maximum missed turns reached. Please obtain a new token to re-enter the queue.',
            now: nowIso,
          });
        });
        if (realtimeEmitter) realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: 'MISSED' });
        return { public_id: token.public_id, token_code: token.token_code, status: 'MISSED' };
      }

      const downstream = runInTransaction(db, () => {
        const newKey = staffRepo.computeRequeueOrderKey({
          serviceId: token.service_id,
          serviceDate: token.service_date,
          tokenId: token.id,
          policy: settings.missed_turn_policy,
          offset: settings.requeue_offset_positions,
        });
        staffRepo.setRequeued({
          tokenId: token.id,
          targetStatus: 'REQUEUED',
          queueOrderKey: newKey,
          now: nowIso,
        });
        tokenRepo.insertHistory({
          tokenId: token.id,
          fromStatus: 'ABSENT',
          toStatus: 'REQUEUED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: `Re-queued under policy ${settings.missed_turn_policy}`,
          now: nowIso,
        });
        tokenRepo.insertNotification({
          tokenId: token.id,
          type: 'REQUEUED',
          title: 'Token re-queued',
          message: 'Your token has been placed back into the queue. Watch your updated estimated return window.',
          now: nowIso,
        });
        return queueService._recalculateInTransaction({
          serviceId: token.service_id,
          serviceDate: token.service_date,
          triggerReason: 'REQUEUED',
        });
      });

      if (realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: 'REQUEUED' });
        broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status: 'REQUEUED' };
    },

    markMissed({ publicId, establishmentId, reason, actor }) {
      const token = staffRepo.findTokenScoped(publicId, establishmentId);
      if (!token) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
      if (!['ABSENT', 'CALLED', 'NOTIFIED'].includes(token.status)) {
        throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${token.token_code} cannot be marked missed from ${token.status}.`);
      }
      const note = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 160) : 'Marked missed by staff';
      const nowIso = nowFn().toISOString();

      const downstream = runInTransaction(db, () => {
        staffRepo.updateStatus({ tokenId: token.id, status: 'MISSED', now: nowIso });
        tokenRepo.insertHistory({
          tokenId: token.id,
          fromStatus: token.status,
          toStatus: 'MISSED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: note,
          now: nowIso,
        });
        tokenRepo.insertNotification({
          tokenId: token.id,
          type: 'MISSED_TURN',
          title: 'Turn missed',
          message: 'Your turn was marked missed. Please register at the entrance if you still need service.',
          now: nowIso,
        });
        return queueService._recalculateInTransaction({
          serviceId: token.service_id,
          serviceDate: token.service_date,
          triggerReason: 'MISSED',
        });
      });

      if (realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: 'MISSED' });
        broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status: 'MISSED' };
    },

    cancelToken({ publicId, establishmentId, reason, actor }) {
      const token = staffRepo.findTokenScoped(publicId, establishmentId);
      if (!token) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
      if (['COMPLETED', 'CANCELLED', 'MISSED', 'EXPIRED'].includes(token.status)) {
        throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${token.token_code} is already closed.`);
      }
      const note = sanitizeReason(reason, 'cancellation reason');
      const nowIso = nowFn().toISOString();

      const downstream = runInTransaction(db, () => {
        staffRepo.setCancelled({ tokenId: token.id, now: nowIso });
        tokenRepo.insertHistory({
          tokenId: token.id,
          fromStatus: token.status,
          toStatus: 'CANCELLED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: note,
          now: nowIso,
        });
        tokenRepo.insertNotification({
          tokenId: token.id,
          type: 'CANCELLED',
          title: 'Token cancelled',
          message: `Your token was cancelled by staff. Reason: ${note}`,
          now: nowIso,
        });
        return queueService._recalculateInTransaction({
          serviceId: token.service_id,
          serviceDate: token.service_date,
          triggerReason: 'CANCELLED',
        });
      });

      if (realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: 'CANCELLED' });
        broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status: 'CANCELLED' };
    },

    createWalkInToken({ serviceId, establishmentId, customerName, travelTimeBufferMinutes, actor }) {
      const service = resolveScopedService(serviceId, establishmentId);
      const settings = serviceRepo.getEffectiveSettings(establishmentId, service.id);
      const safeName = typeof customerName === 'string' && customerName.trim() ? customerName.trim().slice(0, 40) : null;
      const safeBuffer = Math.max(0, Math.min(settings.max_travel_buffer_minutes ?? 60, Number.parseInt(travelTimeBufferMinutes, 10) || 0));
      const now = nowFn();
      const nowIso = now.toISOString();
      const serviceDate = formatServiceDate(now, service.timezone);

      const created = runInTransaction(db, () => {
        const seq = tokenRepo.nextDailySequence(service.id, serviceDate);
        const tokenCode = `${String(service.token_prefix).toUpperCase()}-${String(seq).padStart(3, '0')}`;
        const publicId = `tok_${crypto.randomUUID()}`;
        const trackingToken = `trk_${crypto.randomBytes(24).toString('base64url')}`;

        const tokenId = tokenRepo.insertToken({
          publicId,
          trackingToken,
          idempotencyKey: null,
          establishmentId,
          serviceId: service.id,
          registrationQrId: null,
          serviceDate,
          sequenceNumber: seq,
          tokenCode,
          customerName: safeName,
          source: 'STAFF_ASSISTED',
          queueOrderKey: seq,
          travelTimeBufferMinutes: safeBuffer,
          windowStart: null,
          windowEnd: null,
          promptAt: null,
          now: nowIso,
        });

        tokenRepo.insertHistory({
          tokenId,
          fromStatus: null,
          toStatus: 'WAITING',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: 'Staff-assisted walk-in registration',
          now: nowIso,
        });
        tokenRepo.insertNotification({
          tokenId,
          type: 'TOKEN_ISSUED',
          title: `Token ${tokenCode} issued`,
          message: 'Registered by desk staff. Watch your estimated return window.',
          now: nowIso,
        });

        const updates = queueService._recalculateInTransaction({
          serviceId: service.id,
          serviceDate,
          triggerReason: 'TOKEN_ISSUED',
        });
        return { row: tokenRepo.findByTrackingToken(trackingToken), updates };
      });

      if (realtimeEmitter) {
        realtimeEmitter.emitTokenMutation({ trackingToken: created.row.tracking_token, action: 'TOKEN_ISSUED' });
        broadcastUpdates(created.updates);
      }
      return {
        public_id: created.row.public_id,
        token_code: created.row.token_code,
        status: created.row.status,
      };
    },
  };
}
