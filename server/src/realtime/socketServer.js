import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { parseCookies } from '../utils/cookies.js';

const TRACKING_TOKEN_RE = /^trk_[a-zA-Z0-9_-]{20,80}$/;

/**
 * Room naming helpers — rooms are ALWAYS derived server-side.
 * Clients may never supply raw room names.
 */
function tokenRoom(trackingToken) {
  return `token:${trackingToken}`;
}

function publicServiceRoom(serviceId) {
  return `service:${serviceId}:public`;
}

function staffServiceRoom(serviceId) {
  return `staff:service:${serviceId}`;
}

function adminEstablishmentRoom(establishmentId) {
  return `admin:establishment:${establishmentId}`;
}

function reply(ack, payload) {
  if (typeof ack === 'function') {
    ack(payload);
  }
}

/**
 * Creates an authorized Socket.IO server and a post-commit monotonic event emitter.
 */
export function createSocketServer({
  httpServer,
  config,
  authService,
  serviceRepo,
  tokenRepo,
  getCustomerTokenDto,
}) {
  const allowSet = new Set(config.allowedOrigins);

  const io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (allowSet.has(normalized)) return callback(null, true);
        return callback(new Error('CORS_ORIGIN_DENIED'));
      },
      credentials: true,
    },
    // Allow graceful fallback from WebSocket to HTTP long-polling on restrictive networks
    transports: ['websocket', 'polling'],
  });

  // Monotonic sequence counters per stream so clients ignore duplicate or stale out-of-order events
  const streamSeq = new Map();
  function nextSeq(streamKey) {
    const next = (streamSeq.get(streamKey) || 0) + 1;
    streamSeq.set(streamKey, next);
    return next;
  }

  function makeEventMeta(streamKey) {
    return {
      event_id: `evt_${crypto.randomUUID()}`,
      seq: nextSeq(streamKey),
      emitted_at: new Date().toISOString(),
    };
  }

  // Handshake auth: attach authenticated Staff/Admin from HttpOnly cookie when present.
  // Anonymous customers remain allowed to connect and authorize per opaque tracking_token.
  io.use(async (socket, next) => {
    socket.data.user = null;
    socket.data.joinedTokenRoom = null;
    socket.data.joinedPublicServiceRoom = null;
    socket.data.joinedStaffRooms = new Set();
    socket.data.joinedAdminRoom = null;

    try {
      if (authService) {
        const cookies = parseCookies(socket.handshake.headers?.cookie);
        const rawToken = cookies[config.sessionCookieName];
        if (rawToken) {
          const resolved = await authService.resolveSession(rawToken);
          if (resolved) {
            socket.data.user = resolved.user;
          }
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  io.on('connection', (socket) => {
    // 1. Customer private token subscription (plus sanitized public service summary)
    socket.on('join:token', async (payload, ack) => {
      try {
        const rawTrackingToken = typeof payload?.tracking_token === 'string' ? payload.tracking_token.trim() : '';
        if (!TRACKING_TOKEN_RE.test(rawTrackingToken)) {
          return reply(ack, {
            ok: false,
            error: { code: 'INVALID_TRACKING_TOKEN', message: 'Tracking token format is invalid.' },
          });
        }

        const row = await tokenRepo.findByTrackingToken(rawTrackingToken);
        if (!row) {
          return reply(ack, {
            ok: false,
            error: { code: 'TOKEN_NOT_FOUND', message: 'Token could not be found.' },
          });
        }

        if (socket.data.joinedTokenRoom && socket.data.joinedTokenRoom !== tokenRoom(rawTrackingToken)) {
          socket.leave(socket.data.joinedTokenRoom);
        }
        if (
          socket.data.joinedPublicServiceRoom &&
          socket.data.joinedPublicServiceRoom !== publicServiceRoom(row.service_id)
        ) {
          socket.leave(socket.data.joinedPublicServiceRoom);
        }

        const tRoom = tokenRoom(rawTrackingToken);
        const sRoom = publicServiceRoom(row.service_id);
        socket.join(tRoom);
        socket.join(sRoom);
        socket.data.joinedTokenRoom = tRoom;
        socket.data.joinedPublicServiceRoom = sRoom;

        return reply(ack, {
          ok: true,
          token_code: row.token_code,
          status: row.status,
          service_id: row.service_id,
          token_seq: streamSeq.get(tRoom) || 0,
          summary_seq: streamSeq.get(sRoom) || 0,
        });
      } catch {
        return reply(ack, { ok: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to subscribe to token.' } });
      }
    });

    socket.on('leave:token', (_payload, ack) => {
      if (socket.data.joinedTokenRoom) {
        socket.leave(socket.data.joinedTokenRoom);
        socket.data.joinedTokenRoom = null;
      }
      if (socket.data.joinedPublicServiceRoom) {
        socket.leave(socket.data.joinedPublicServiceRoom);
        socket.data.joinedPublicServiceRoom = null;
      }
      return reply(ack, { ok: true });
    });

    // 2. Staff/Admin service queue room (STRICTLY verified against establishment scope)
    socket.on('join:staff_service', async (payload, ack) => {
      try {
        const user = socket.data.user;
        if (!user) {
          return reply(ack, {
            ok: false,
            error: { code: 'UNAUTHENTICATED', message: 'Authentication required for staff queue updates.' },
          });
        }
        if (user.role !== 'STAFF' && user.role !== 'ADMIN') {
          return reply(ack, {
            ok: false,
            error: { code: 'FORBIDDEN', message: 'Staff or Admin role required.' },
          });
        }

        const serviceId = Number(payload?.service_id);
        if (!Number.isInteger(serviceId) || serviceId <= 0) {
          return reply(ack, {
            ok: false,
            error: { code: 'VALIDATION_ERROR', message: 'Valid service_id is required.' },
          });
        }

        const service = await serviceRepo.findWithScopeById(serviceId);
        if (!service || service.is_active !== 1 || service.department_is_active !== 1) {
          return reply(ack, {
            ok: false,
            error: { code: 'SERVICE_NOT_FOUND', message: 'Service could not be found.' },
          });
        }

        if (service.establishment_id !== user.establishment_id) {
          return reply(ack, {
            ok: false,
            error: {
              code: 'ESTABLISHMENT_SCOPE_DENIED',
              message: 'Access is restricted to your assigned establishment.',
            },
          });
        }

        const room = staffServiceRoom(service.id);
        socket.join(room);
        socket.data.joinedStaffRooms.add(room);
        return reply(ack, { ok: true, service_id: service.id, seq: streamSeq.get(room) || 0 });
      } catch {
        return reply(ack, { ok: false, error: { code: 'INTERNAL_ERROR', message: 'Unable to subscribe to service.' } });
      }
    });

    socket.on('leave:staff_service', (payload, ack) => {
      const serviceId = Number(payload?.service_id);
      if (Number.isInteger(serviceId) && serviceId > 0) {
        const room = staffServiceRoom(serviceId);
        if (socket.data.joinedStaffRooms.has(room)) {
          socket.leave(room);
          socket.data.joinedStaffRooms.delete(room);
        }
      }
      return reply(ack, { ok: true });
    });

    // 3. Admin establishment room (NEVER trusts client-supplied establishment_id)
    socket.on('join:admin_establishment', (payload, ack) => {
      const user = socket.data.user;
      if (!user) {
        return reply(ack, {
          ok: false,
          error: { code: 'UNAUTHENTICATED', message: 'Authentication required for admin updates.' },
        });
      }
      if (user.role !== 'ADMIN') {
        return reply(ack, {
          ok: false,
          error: { code: 'FORBIDDEN', message: 'Admin role required.' },
        });
      }

      // If a client passed an establishment_id, reject mismatches instead of silently joining it
      if (payload?.establishment_id !== undefined && payload?.establishment_id !== null) {
        const requestedId = Number(payload.establishment_id);
        if (!Number.isInteger(requestedId) || requestedId !== user.establishment_id) {
          return reply(ack, {
            ok: false,
            error: {
              code: 'ESTABLISHMENT_SCOPE_DENIED',
              message: 'Access is restricted to your authorized establishment.',
            },
          });
        }
      }

      const room = adminEstablishmentRoom(user.establishment_id);
      socket.join(room);
      socket.data.joinedAdminRoom = room;
      return reply(ack, { ok: true, seq: streamSeq.get(room) || 0 });
    });

    socket.on('leave:admin_establishment', (_payload, ack) => {
      if (socket.data.joinedAdminRoom) {
        socket.leave(socket.data.joinedAdminRoom);
        socket.data.joinedAdminRoom = null;
      }
      return reply(ack, { ok: true });
    });

    socket.on('disconnect', () => {
      socket.data.joinedTokenRoom = null;
      socket.data.joinedPublicServiceRoom = null;
      socket.data.joinedStaffRooms.clear();
      socket.data.joinedAdminRoom = null;
    });
  });

  async function buildPublicServiceSummary({ serviceId, serviceDate }) {
    const service = await serviceRepo.findWithScopeById(serviceId);
    const waitingCount = await tokenRepo.countActiveWaiting(serviceId, serviceDate);
    const activeCounters = await serviceRepo.countActiveCounters(serviceId);
    const currentlyServingCodes = await tokenRepo.getCurrentlyServingCodes(serviceId, serviceDate);
    return {
      service_id: serviceId,
      waiting_count: waitingCount,
      active_counters: activeCounters,
      currently_serving_codes: currentlyServingCodes,
      current_delay_minutes: service?.current_delay_minutes || 0,
      delay_reason: service?.delay_reason || null,
      ...makeEventMeta(publicServiceRoom(serviceId)),
    };
  }

  /**
   * Call ONLY AFTER the libSQL transaction has committed.
   */
  const emitter = {
    async emitTokenMutation({ trackingToken, action, notification = null }) {
      const row = await tokenRepo.findByTrackingToken(trackingToken);
      if (!row) return;

      // 1. Private customer token update
      const tRoom = tokenRoom(row.tracking_token);
      const tokenDto = getCustomerTokenDto
        ? await getCustomerTokenDto(row)
        : {
            token_code: row.token_code,
            tracking_token: row.tracking_token,
            status: row.status,
            priority_level: row.priority_level,
          };
      io.to(tRoom).emit('token:updated', {
        ...tokenDto,
        ...makeEventMeta(tRoom),
      });

      if (notification) {
        io.to(tRoom).emit('notification:created', {
          ...notification,
          ...makeEventMeta(`${tRoom}:notif`),
        });
      }

      // 2. Sanitized public service summary (NO PII, NO tracking tokens, NO cookies)
      const sRoom = publicServiceRoom(row.service_id);
      io.to(sRoom).emit(
        'service:summary_updated',
        await buildPublicServiceSummary({ serviceId: row.service_id, serviceDate: row.service_date }),
      );

      // 3. Scoped staff room delta (uses public_id — NEVER exposes raw customer tracking_token)
      const stRoom = staffServiceRoom(row.service_id);
      io.to(stRoom).emit('queue:snapshot_delta', {
        service_id: row.service_id,
        action,
        token: {
          public_id: row.public_id,
          token_code: row.token_code,
          customer_name: row.customer_name,
          status: row.status,
          priority_level: row.priority_level,
          arrival_verified_at: row.arrival_verified_at,
          estimated_return_window_start: row.estimated_return_window_start,
          estimated_return_window_end: row.estimated_return_window_end,
          counter_label: row.counter_label || null,
        },
        ...makeEventMeta(stRoom),
      });

      // 4. Scoped admin analytics tick (lightweight aggregate cue, zero PII)
      const adRoom = adminEstablishmentRoom(row.establishment_id);
      io.to(adRoom).emit('analytics:tick', {
        action,
        service_id: row.service_id,
        ...makeEventMeta(adRoom),
      });
    },

    emitPriorityAlert({ establishmentId, serviceId, tokenCode, previousPriority, newPriority, reasonCategory, changedBy }) {
      const payload = {
        token_code: tokenCode,
        previous_priority: previousPriority,
        new_priority: newPriority,
        reason_category: reasonCategory,
        changed_by: changedBy,
      };
      const stRoom = staffServiceRoom(serviceId);
      io.to(stRoom).emit('priority:alert', { ...payload, ...makeEventMeta(`${stRoom}:prio`) });
      const adRoom = adminEstablishmentRoom(establishmentId);
      io.to(adRoom).emit('priority:alert', { ...payload, ...makeEventMeta(`${adRoom}:prio`) });
    },

    emitCounterUpdated({ establishmentId, serviceId, counter }) {
      const payload = {
        counter,
        service_id: serviceId,
      };
      const stRoom = staffServiceRoom(serviceId);
      io.to(stRoom).emit('counter:updated', { ...payload, ...makeEventMeta(`${stRoom}:cnt`) });
      const adRoom = adminEstablishmentRoom(establishmentId);
      io.to(adRoom).emit('counter:updated', { ...payload, ...makeEventMeta(`${adRoom}:cnt`) });
    },
  };

  return {
    io,
    emitter,
    close: () => new Promise((resolve) => io.close(() => resolve())),
  };
}
