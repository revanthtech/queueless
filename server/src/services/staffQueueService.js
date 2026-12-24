import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { runInTransaction } from '../db/client.js';
import { createStaffRepository } from '../repositories/staffRepository.js';
import { createServiceRepository } from '../repositories/serviceRepository.js';
import { createTokenRepository } from '../repositories/tokenRepository.js';
import { createPredictionRepository } from '../repositories/predictionRepository.js';
import { formatServiceDate } from '../utils/returnWindow.js';
import { isDurationSampleOutlier } from './predictionService.js';

const VERIFIABLE_STATUSES = new Set(['WAITING', 'NOTIFIED', 'DELAYED', 'ABSENT', 'REQUEUED']);
const CALLABLE_STATUSES = new Set(['ARRIVED_VERIFIED']);

function sanitizeReason(raw, label = 'reason') {
  const clean = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!clean || clean.length < 3 || clean.length > 200) {
    throw new AppError(400, 'VALIDATION_ERROR', `A clear ${label} (3–200 characters) is required.`);
  }
  return clean;
}

/**
 * Staff queue operations & P7-03 audited manual arrival-verification override.
 * All multi-step writes execute inside explicit @libsql/client write transactions.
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
  async function broadcastUpdates(emitList = []) {
    if (!realtimeEmitter) return;
    for (const evt of emitList) {
      await realtimeEmitter.emitTokenMutation(evt);
    }
  }

  async function resolveScopedService(serviceId, establishmentId) {
    const id = Number(serviceId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Valid serviceId is required.');
    }
    const service = await serviceRepo.findWithScopeById(id);
    if (!service || service.is_active !== 1) {
      throw new AppError(404, 'SERVICE_NOT_FOUND', 'Service could not be found.');
    }
    if (service.establishment_id !== establishmentId) {
      throw new AppError(403, 'ESTABLISHMENT_SCOPE_DENIED', 'Access is restricted to your assigned establishment.');
    }
    return service;
  }

  async function resolveScopedCounter(counterId, establishmentId, expectedServiceId = null) {
    if (counterId === undefined || counterId === null || counterId === '') return null;
    const id = Number(counterId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Valid counter_id is required.');
    }
    const counter = await staffRepo.findCounterScoped(id, establishmentId);
    if (!counter) {
      throw new AppError(404, 'COUNTER_NOT_FOUND', 'Counter not found in your establishment.');
    }
    if (expectedServiceId !== null && counter.service_id !== expectedServiceId) {
      throw new AppError(400, 'COUNTER_SERVICE_MISMATCH', 'Counter does not belong to the selected service.');
    }
    return counter;
  }

  return {
    async getOverview({ establishmentId }) {
      const now = nowFn();
      const serviceList = await staffRepo.listServices(establishmentId, formatServiceDate(now, 'UTC'));
      const counters = await staffRepo.listCounters(establishmentId);

      const enriched = [];
      for (const svc of serviceList) {
        const scope = await serviceRepo.findWithScopeById(svc.id);
        const serviceDate = formatServiceDate(now, scope?.timezone || 'UTC');
        const rows = await staffRepo.listQueueTokens(svc.id, serviceDate);
        enriched.push({
          ...svc,
          is_accepting_tokens: svc.is_accepting_tokens === 1,
          waiting_count: rows.filter((r) => ['WAITING', 'NOTIFIED', 'ARRIVED_VERIFIED', 'DELAYED', 'REQUEUED'].includes(r.status)).length,
          verified_count: rows.filter((r) => r.status === 'ARRIVED_VERIFIED').length,
          active_now_count: rows.filter((r) => r.status === 'CALLED' || r.status === 'IN_SERVICE').length,
          absent_count: rows.filter((r) => r.status === 'ABSENT').length,
          counters: counters.filter((c) => c.service_id === svc.id),
        });
      }

      return { services: enriched, counters };
    },

    async getServiceQueue({ serviceId, establishmentId }) {
      const service = await resolveScopedService(serviceId, establishmentId);
      const now = nowFn();
      const serviceDate = formatServiceDate(now, service.timezone);
      const settings = await serviceRepo.getEffectiveSettings(establishmentId, service.id);
      const graceMs = (settings.grace_period_minutes ?? 10) * 60 * 1000;
      const rawTokens = await staffRepo.listQueueTokens(service.id, serviceDate);
      const tokens = rawTokens.map((t) => {
        const refTimeIso = t.called_at || t.estimated_return_window_end;
        const isOverdue =
          (t.status === 'CALLED' || t.status === 'NOTIFIED') &&
          refTimeIso &&
          now.getTime() - new Date(refTimeIso).getTime() >= graceMs;
        return { ...t, is_overdue: Boolean(isOverdue) };
      });
      const counters = (await staffRepo.listCounters(establishmentId)).filter((c) => c.service_id === service.id);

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

    async updateCounterStatus({ counterId, establishmentId, status, actor }) {
      if (!['ACTIVE', 'PAUSED', 'CLOSED'].includes(status)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'status must be ACTIVE, PAUSED, or CLOSED.');
      }
      const counter = await resolveScopedCounter(counterId, establishmentId);
      const now = nowFn();
      const nowIso = now.toISOString();
      const serviceDate = formatServiceDate(now, counter.timezone);

      const emitList = await runInTransaction(db, async (tx) => {
        const txStaffRepo = createStaffRepository(tx);
        const assignedUser = status === 'CLOSED' ? null : actor.id;
        await txStaffRepo.updateCounterStatus({
          counterId: counter.id,
          status,
          assignedUserId: assignedUser,
          now: nowIso,
        });
        return queueService._recalculateInTransaction(tx, {
          serviceId: counter.service_id,
          serviceDate,
          triggerReason: 'COUNTER_STATUS_UPDATED',
        });
      });

      await broadcastUpdates(emitList);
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

    async manualVerifyArrival({ publicId, establishmentId, reason, actor }) {
      const cleanReason = sanitizeReason(reason, 'reason');
      const nowIso = nowFn().toISOString();

      const token = await runInTransaction(db, async (tx) => {
        const txStaffRepo = createStaffRepository(tx);
        const txTokenRepo = createTokenRepository(tx);
        const row = await txStaffRepo.findTokenScoped(publicId, establishmentId);
        if (!row) {
          throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
        }
        if (row.status === 'ARRIVED_VERIFIED') {
          throw new AppError(409, 'ALREADY_VERIFIED', `Token ${row.token_code} is already verified.`);
        }
        if (!VERIFIABLE_STATUSES.has(row.status)) {
          throw new AppError(
            409,
            'INVALID_STATUS_TRANSITION',
            `Token ${row.token_code} is currently ${row.status.toLowerCase().replace('_', ' ')} and cannot be manually verified.`,
          );
        }

        await txStaffRepo.setManualVerified({ tokenId: row.id, now: nowIso });
        await txTokenRepo.insertHistory({
          tokenId: row.id,
          fromStatus: row.status,
          toStatus: 'ARRIVED_VERIFIED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: cleanReason,
          metadata: { manual_override: true },
          now: nowIso,
        });
        await txTokenRepo.insertNotification({
          tokenId: row.id,
          type: 'ARRIVAL_VERIFIED',
          title: 'Arrival verified by staff',
          message: 'Desk staff has confirmed your physical arrival. Please stay nearby until called.',
          now: nowIso,
        });
        return row;
      });

      if (realtimeEmitter) {
        await realtimeEmitter.emitTokenMutation({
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

    async callNext({ serviceId, establishmentId, counterId, actor }) {
      const service = await resolveScopedService(serviceId, establishmentId);
      const counter = await resolveScopedCounter(counterId, establishmentId, service.id);
      const now = nowFn();
      const nowIso = now.toISOString();
      const serviceDate = formatServiceDate(now, service.timezone);

      const result = await runInTransaction(db, async (tx) => {
        const txStaffRepo = createStaffRepository(tx);
        const txTokenRepo = createTokenRepository(tx);

        const next = await txStaffRepo.pickNextEligible({
          serviceId: service.id,
          serviceDate,
        });
        if (!next) {
          const waitingCount = await txTokenRepo.countActiveWaiting(service.id, serviceDate);
          if (waitingCount > 0) {
            throw new AppError(
              409,
              'ARRIVAL_VERIFICATION_REQUIRED',
              'No arrival-verified customers are ready to be called. Verify a customer via Arrival QR or manual staff override first.',
            );
          }
          throw new AppError(404, 'QUEUE_EMPTY', 'No eligible waiting tokens in this queue.');
        }

        await txStaffRepo.setCalled({
          tokenId: next.id,
          counterId: counter ? counter.id : null,
          now: nowIso,
        });
        await txTokenRepo.insertHistory({
          tokenId: next.id,
          fromStatus: next.status,
          toStatus: 'CALLED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: counter ? `Called next to ${counter.label}` : 'Called next by staff',
          now: nowIso,
        });
        await txTokenRepo.insertNotification({
          tokenId: next.id,
          type: 'TURN_CALLED',
          title: `Token ${next.token_code} called`,
          message: counter ? `Please proceed to ${counter.label}.` : 'Please proceed to the service desk.',
          now: nowIso,
        });

        const downstream = await queueService._recalculateInTransaction(tx, {
          serviceId: service.id,
          serviceDate,
          triggerReason: 'TOKEN_CALLED',
        });
        return { next, downstream };
      });

      if (realtimeEmitter) {
        await realtimeEmitter.emitTokenMutation({
          trackingToken: result.next.tracking_token,
          action: 'TOKEN_CALLED',
          notification: {
            notification_type: 'TURN_CALLED',
            title: `Token ${result.next.token_code} called`,
            message: counter ? `Please proceed to ${counter.label}.` : 'Please proceed to the service desk.',
            created_at: nowIso,
          },
        });
        await broadcastUpdates(result.downstream);
      }

      return {
        public_id: result.next.public_id,
        token_code: result.next.token_code,
        status: 'CALLED',
        counter_label: counter ? counter.label : null,
      };
    },

    async callSpecific({ publicId, establishmentId, counterId, actor }) {
      const nowIso = nowFn().toISOString();
      const { token, counter, downstream } = await runInTransaction(db, async (tx) => {
        const txStaffRepo = createStaffRepository(tx);
        const txTokenRepo = createTokenRepository(tx);
        const row = await txStaffRepo.findTokenScoped(publicId, establishmentId);
        if (!row) {
          throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
        }
        if (VERIFIABLE_STATUSES.has(row.status)) {
          throw new AppError(
            409,
            'ARRIVAL_VERIFICATION_REQUIRED',
            `Token ${row.token_code} cannot be called until arrival is verified. Ask the customer to scan the Arrival Verification QR or complete manual staff verification with a reason.`,
          );
        }
        if (!CALLABLE_STATUSES.has(row.status)) {
          throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${row.token_code} cannot be called from ${row.status}.`);
        }
        let resolvedCounter = null;
        if (counterId !== undefined && counterId !== null && counterId !== '') {
          const cid = Number(counterId);
          if (!Number.isInteger(cid) || cid <= 0) {
            throw new AppError(400, 'VALIDATION_ERROR', 'Valid counter_id is required.');
          }
          resolvedCounter = await txStaffRepo.findCounterScoped(cid, establishmentId);
          if (!resolvedCounter) {
            throw new AppError(404, 'COUNTER_NOT_FOUND', 'Counter not found in your establishment.');
          }
          if (resolvedCounter.service_id !== row.service_id) {
            throw new AppError(400, 'COUNTER_SERVICE_MISMATCH', 'Counter does not belong to the selected service.');
          }
        }

        await txStaffRepo.setCalled({
          tokenId: row.id,
          counterId: resolvedCounter ? resolvedCounter.id : null,
          now: nowIso,
        });
        await txTokenRepo.insertHistory({
          tokenId: row.id,
          fromStatus: row.status,
          toStatus: 'CALLED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: resolvedCounter ? `Called to ${resolvedCounter.label}` : 'Called by staff',
          now: nowIso,
        });
        await txTokenRepo.insertNotification({
          tokenId: row.id,
          type: 'TURN_CALLED',
          title: `Token ${row.token_code} called`,
          message: resolvedCounter ? `Please proceed to ${resolvedCounter.label}.` : 'Please proceed to the service desk.',
          now: nowIso,
        });
        const updates = await queueService._recalculateInTransaction(tx, {
          serviceId: row.service_id,
          serviceDate: row.service_date,
          triggerReason: 'TOKEN_CALLED',
        });
        return { token: row, counter: resolvedCounter, downstream: updates };
      });

      if (realtimeEmitter) {
        await realtimeEmitter.emitTokenMutation({
          trackingToken: token.tracking_token,
          action: 'TOKEN_CALLED',
          notification: {
            notification_type: 'TURN_CALLED',
            title: `Token ${token.token_code} called`,
            message: counter ? `Please proceed to ${counter.label}.` : 'Please proceed to the service desk.',
            created_at: nowIso,
          },
        });
        await broadcastUpdates(downstream);
      }

      return { public_id: token.public_id, token_code: token.token_code, status: 'CALLED', counter_label: counter ? counter.label : null };
    },

    async startService({ publicId, establishmentId, actor }) {
      const nowIso = nowFn().toISOString();
      const { token, downstream } = await runInTransaction(db, async (tx) => {
        const txStaffRepo = createStaffRepository(tx);
        const txTokenRepo = createTokenRepository(tx);
        const row = await txStaffRepo.findTokenScoped(publicId, establishmentId);
        if (!row) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
        if (row.status !== 'CALLED') {
          throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${row.token_code} must be CALLED before starting service.`);
        }
        await txStaffRepo.setInService({ tokenId: row.id, now: nowIso });
        await txTokenRepo.insertHistory({
          tokenId: row.id,
          fromStatus: row.status,
          toStatus: 'IN_SERVICE',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: 'Service started',
          now: nowIso,
        });
        const updates = await queueService._recalculateInTransaction(tx, {
          serviceId: row.service_id,
          serviceDate: row.service_date,
          triggerReason: 'SERVICE_STARTED',
        });
        return { token: row, downstream: updates };
      });

      if (realtimeEmitter) {
        await realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: 'SERVICE_STARTED' });
        await broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status: 'IN_SERVICE' };
    },

    async completeService({ publicId, establishmentId, actor }) {
      const nowIso = nowFn().toISOString();
      const { token, downstream } = await runInTransaction(db, async (tx) => {
        const txStaffRepo = createStaffRepository(tx);
        const txTokenRepo = createTokenRepository(tx);
        const txServiceRepo = createServiceRepository(tx);
        const txPredRepo = predictionRepo ? createPredictionRepository(tx) : null;

        const row = await txStaffRepo.findTokenScoped(publicId, establishmentId);
        if (!row) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
        if (row.status !== 'IN_SERVICE') {
          throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${row.token_code} must be IN_SERVICE to complete.`);
        }

        await txStaffRepo.setCompleted({ tokenId: row.id, now: nowIso });
        await txTokenRepo.insertHistory({
          tokenId: row.id,
          fromStatus: 'IN_SERVICE',
          toStatus: 'COMPLETED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: 'Service completed',
          now: nowIso,
        });

        const service = await txServiceRepo.findWithScopeById(row.service_id);
        const startIso = row.service_started_at || row.called_at;
        if (startIso && service && txPredRepo) {
          const durationSec = Math.round((new Date(nowIso).getTime() - new Date(startIso).getTime()) / 1000);
          if (durationSec > 0) {
            const recent = await txPredRepo.getRecentSamples(row.service_id, 30);
            const validExisting = recent.filter((s) => s.is_outlier !== 1).map((s) => s.duration_seconds);
            const isOutlier = isDurationSampleOutlier(durationSec, validExisting, service.default_service_minutes);
            await txPredRepo.recordDurationSample({
              serviceId: row.service_id,
              tokenId: row.id,
              durationSeconds: durationSec,
              isOutlier,
              recordedAt: nowIso,
            });
          }
        }

        const updates = await queueService._recalculateInTransaction(tx, {
          serviceId: row.service_id,
          serviceDate: row.service_date,
          triggerReason: 'SERVICE_COMPLETED',
        });
        return { token: row, downstream: updates };
      });

      if (realtimeEmitter) {
        await realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: 'SERVICE_COMPLETED' });
        await broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status: 'COMPLETED' };
    },

    async markAbsent({ publicId, establishmentId, reason, actor }) {
      const note = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 160) : 'No response during call/grace period';
      const nowIso = nowFn().toISOString();

      const { token, targetStatus, nextMissCount, downstream } = await runInTransaction(db, async (tx) => {
        const txStaffRepo = createStaffRepository(tx);
        const txServiceRepo = createServiceRepository(tx);
        const txTokenRepo = createTokenRepository(tx);

        const row = await txStaffRepo.findTokenScoped(publicId, establishmentId);
        if (!row) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
        if (!['NOTIFIED', 'CALLED', 'ARRIVED_VERIFIED', 'WAITING', 'DELAYED', 'REQUEUED'].includes(row.status)) {
          throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${row.token_code} cannot be marked absent from ${row.status}.`);
        }

        const settings = await txServiceRepo.getEffectiveSettings(establishmentId, row.service_id);
        const misses = row.missed_turn_count + 1;
        const autoMiss = settings.missed_turn_policy === 'MARK_MISSED' && misses >= settings.max_missed_turns;
        const nextStatus = autoMiss ? 'MISSED' : 'ABSENT';

        await txStaffRepo.setAbsent({ tokenId: row.id, targetStatus: nextStatus, now: nowIso });
        await txTokenRepo.insertHistory({
          tokenId: row.id,
          fromStatus: row.status,
          toStatus: nextStatus,
          actorType: actor.role,
          actorUserId: actor.id,
          reason: note,
          now: nowIso,
        });
        await txTokenRepo.insertNotification({
          tokenId: row.id,
          type: autoMiss ? 'MISSED_TURN' : 'MARKED_ABSENT',
          title: autoMiss ? 'Turn missed' : 'Marked absent',
          message: autoMiss
            ? 'Maximum missed turns reached. Please register again at the desk if you still need service.'
            : 'We could not confirm you were present when called. Scan the desk Arrival QR or speak to staff about re-queueing.',
          now: nowIso,
        });
        const updates = await queueService._recalculateInTransaction(tx, {
          serviceId: row.service_id,
          serviceDate: row.service_date,
          triggerReason: nextStatus,
        });
        return { token: row, targetStatus: nextStatus, nextMissCount: misses, downstream: updates };
      });

      if (realtimeEmitter) {
        await realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: targetStatus });
        await broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status: targetStatus, missed_turn_count: nextMissCount };
    },

    async requeue({ publicId, establishmentId, actor }) {
      const nowIso = nowFn().toISOString();

      const { token, status, downstream } = await runInTransaction(db, async (tx) => {
        const txStaffRepo = createStaffRepository(tx);
        const txServiceRepo = createServiceRepository(tx);
        const txTokenRepo = createTokenRepository(tx);

        const row = await txStaffRepo.findTokenScoped(publicId, establishmentId);
        if (!row) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
        if (row.status !== 'ABSENT') {
          throw new AppError(409, 'INVALID_STATUS_TRANSITION', 'Only ABSENT tokens can be re-queued.');
        }

        const settings = await txServiceRepo.getEffectiveSettings(establishmentId, row.service_id);
        if (row.missed_turn_count >= settings.max_missed_turns) {
          await txStaffRepo.updateStatus({ tokenId: row.id, status: 'MISSED', now: nowIso });
          await txTokenRepo.insertHistory({
            tokenId: row.id,
            fromStatus: 'ABSENT',
            toStatus: 'MISSED',
            actorType: actor.role,
            actorUserId: actor.id,
            reason: 'Exceeded max missed turns',
            now: nowIso,
          });
          await txTokenRepo.insertNotification({
            tokenId: row.id,
            type: 'MISSED_TURN',
            title: 'Turn missed',
            message: 'Maximum missed turns reached. Please obtain a new token to re-enter the queue.',
            now: nowIso,
          });
          return { token: row, status: 'MISSED', downstream: [] };
        }

        const newKey = await txStaffRepo.computeRequeueOrderKey({
          serviceId: row.service_id,
          serviceDate: row.service_date,
          tokenId: row.id,
          policy: settings.missed_turn_policy,
          offset: settings.requeue_offset_positions,
        });
        await txStaffRepo.setRequeued({
          tokenId: row.id,
          targetStatus: 'REQUEUED',
          queueOrderKey: newKey,
          now: nowIso,
        });
        await txTokenRepo.insertHistory({
          tokenId: row.id,
          fromStatus: 'ABSENT',
          toStatus: 'REQUEUED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: `Re-queued under policy ${settings.missed_turn_policy}`,
          now: nowIso,
        });
        await txTokenRepo.insertNotification({
          tokenId: row.id,
          type: 'REQUEUED',
          title: 'Token re-queued',
          message: 'Your token has been placed back into the queue. Watch your updated estimated return window.',
          now: nowIso,
        });
        const updates = await queueService._recalculateInTransaction(tx, {
          serviceId: row.service_id,
          serviceDate: row.service_date,
          triggerReason: 'REQUEUED',
        });
        return { token: row, status: 'REQUEUED', downstream: updates };
      });

      if (realtimeEmitter) {
        await realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: status });
        await broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status };
    },

    async markMissed({ publicId, establishmentId, reason, actor }) {
      const note = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 160) : 'Marked missed by staff';
      const nowIso = nowFn().toISOString();

      const { token, downstream } = await runInTransaction(db, async (tx) => {
        const txStaffRepo = createStaffRepository(tx);
        const txTokenRepo = createTokenRepository(tx);
        const row = await txStaffRepo.findTokenScoped(publicId, establishmentId);
        if (!row) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
        if (!['ABSENT', 'CALLED', 'NOTIFIED'].includes(row.status)) {
          throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${row.token_code} cannot be marked missed from ${row.status}.`);
        }

        await txStaffRepo.updateStatus({ tokenId: row.id, status: 'MISSED', now: nowIso });
        await txTokenRepo.insertHistory({
          tokenId: row.id,
          fromStatus: row.status,
          toStatus: 'MISSED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: note,
          now: nowIso,
        });
        await txTokenRepo.insertNotification({
          tokenId: row.id,
          type: 'MISSED_TURN',
          title: 'Turn missed',
          message: 'Your turn was marked missed. Please register at the entrance if you still need service.',
          now: nowIso,
        });
        const updates = await queueService._recalculateInTransaction(tx, {
          serviceId: row.service_id,
          serviceDate: row.service_date,
          triggerReason: 'MISSED',
        });
        return { token: row, downstream: updates };
      });

      if (realtimeEmitter) {
        await realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: 'MISSED' });
        await broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status: 'MISSED' };
    },

    async cancelToken({ publicId, establishmentId, reason, actor }) {
      const note = sanitizeReason(reason, 'cancellation reason');
      const nowIso = nowFn().toISOString();

      const { token, downstream } = await runInTransaction(db, async (tx) => {
        const txStaffRepo = createStaffRepository(tx);
        const txTokenRepo = createTokenRepository(tx);
        const row = await txStaffRepo.findTokenScoped(publicId, establishmentId);
        if (!row) throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found in your establishment.');
        if (['COMPLETED', 'CANCELLED', 'MISSED', 'EXPIRED'].includes(row.status)) {
          throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Token ${row.token_code} is already closed.`);
        }

        await txStaffRepo.setCancelled({ tokenId: row.id, now: nowIso });
        await txTokenRepo.insertHistory({
          tokenId: row.id,
          fromStatus: row.status,
          toStatus: 'CANCELLED',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: note,
          now: nowIso,
        });
        await txTokenRepo.insertNotification({
          tokenId: row.id,
          type: 'CANCELLED',
          title: 'Token cancelled',
          message: `Your token was cancelled by staff. Reason: ${note}`,
          now: nowIso,
        });
        const updates = await queueService._recalculateInTransaction(tx, {
          serviceId: row.service_id,
          serviceDate: row.service_date,
          triggerReason: 'CANCELLED',
        });
        return { token: row, downstream: updates };
      });

      if (realtimeEmitter) {
        await realtimeEmitter.emitTokenMutation({ trackingToken: token.tracking_token, action: 'CANCELLED' });
        await broadcastUpdates(downstream);
      }
      return { public_id: token.public_id, token_code: token.token_code, status: 'CANCELLED' };
    },

    async createWalkInToken({ serviceId, establishmentId, customerName, travelTimeBufferMinutes, actor }) {
      const service = await resolveScopedService(serviceId, establishmentId);
      const settings = await serviceRepo.getEffectiveSettings(establishmentId, service.id);
      const safeName = typeof customerName === 'string' && customerName.trim() ? customerName.trim().slice(0, 40) : null;
      const safeBuffer = Math.max(0, Math.min(settings.max_travel_buffer_minutes ?? 60, Number.parseInt(travelTimeBufferMinutes, 10) || 0));
      const now = nowFn();
      const nowIso = now.toISOString();
      const serviceDate = formatServiceDate(now, service.timezone);

      const created = await runInTransaction(db, async (tx) => {
        const txTokenRepo = createTokenRepository(tx);
        const seq = await txTokenRepo.nextDailySequence(service.id, serviceDate);
        const tokenCode = `${String(service.token_prefix).toUpperCase()}-${String(seq).padStart(3, '0')}`;
        const publicId = `tok_${crypto.randomUUID()}`;
        const trackingToken = `trk_${crypto.randomBytes(24).toString('base64url')}`;

        const tokenId = await txTokenRepo.insertToken({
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

        await txTokenRepo.insertHistory({
          tokenId,
          fromStatus: null,
          toStatus: 'WAITING',
          actorType: actor.role,
          actorUserId: actor.id,
          reason: 'Staff-assisted walk-in registration',
          now: nowIso,
        });
        await txTokenRepo.insertNotification({
          tokenId,
          type: 'TOKEN_ISSUED',
          title: `Token ${tokenCode} issued`,
          message: 'Registered by desk staff. Watch your estimated return window.',
          now: nowIso,
        });

        const updates = await queueService._recalculateInTransaction(tx, {
          serviceId: service.id,
          serviceDate,
          triggerReason: 'TOKEN_ISSUED',
        });
        return { row: await txTokenRepo.findByTrackingToken(trackingToken), updates };
      });

      if (realtimeEmitter) {
        await realtimeEmitter.emitTokenMutation({ trackingToken: created.row.tracking_token, action: 'TOKEN_ISSUED' });
        await broadcastUpdates(created.updates);
      }
      return {
        public_id: created.row.public_id,
        token_code: created.row.token_code,
        status: created.row.status,
      };
    },
  };
}
