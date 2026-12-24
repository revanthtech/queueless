export function createStaffController({ staffQueueService }) {
  const wrap = (fn) => async (req, res, next) => {
    try {
      const data = await fn(req);
      return res.status(200).json({ data });
    } catch (err) {
      return next(err);
    }
  };

  return {
    getServices: wrap((req) =>
      staffQueueService.getOverview({ establishmentId: req.user.establishment_id }),
    ),
    getServiceQueue: wrap((req) =>
      staffQueueService.getServiceQueue({
        serviceId: req.params.serviceId,
        establishmentId: req.user.establishment_id,
      }),
    ),
    updateCounterStatus: wrap((req) =>
      staffQueueService.updateCounterStatus({
        counterId: req.params.counterId,
        establishmentId: req.user.establishment_id,
        status: req.body?.status,
        actor: req.user,
      }),
    ),
    async createWalkIn(req, res, next) {
      try {
        const data = await staffQueueService.createWalkInToken({
          serviceId: req.params.serviceId,
          establishmentId: req.user.establishment_id,
          customerName: req.body?.customer_name,
          travelTimeBufferMinutes: req.body?.travel_time_buffer_minutes,
          actor: req.user,
        });
        return res.status(201).json({ data });
      } catch (err) {
        return next(err);
      }
    },
    callNext: wrap((req) =>
      staffQueueService.callNext({
        serviceId: req.params.serviceId,
        establishmentId: req.user.establishment_id,
        counterId: req.body?.counter_id,
        actor: req.user,
      }),
    ),
    manualVerifyArrival: wrap((req) =>
      staffQueueService.manualVerifyArrival({
        publicId: req.params.publicId,
        establishmentId: req.user.establishment_id,
        reason: req.body?.reason,
        actor: req.user,
      }),
    ),
    callSpecific: wrap((req) =>
      staffQueueService.callSpecific({
        publicId: req.params.publicId,
        establishmentId: req.user.establishment_id,
        counterId: req.body?.counter_id,
        actor: req.user,
      }),
    ),
    startService: wrap((req) =>
      staffQueueService.startService({
        publicId: req.params.publicId,
        establishmentId: req.user.establishment_id,
        actor: req.user,
      }),
    ),
    completeService: wrap((req) =>
      staffQueueService.completeService({
        publicId: req.params.publicId,
        establishmentId: req.user.establishment_id,
        actor: req.user,
      }),
    ),
    markAbsent: wrap((req) =>
      staffQueueService.markAbsent({
        publicId: req.params.publicId,
        establishmentId: req.user.establishment_id,
        reason: req.body?.reason,
        actor: req.user,
      }),
    ),
    requeue: wrap((req) =>
      staffQueueService.requeue({
        publicId: req.params.publicId,
        establishmentId: req.user.establishment_id,
        actor: req.user,
      }),
    ),
    markMissed: wrap((req) =>
      staffQueueService.markMissed({
        publicId: req.params.publicId,
        establishmentId: req.user.establishment_id,
        reason: req.body?.reason,
        actor: req.user,
      }),
    ),
    cancelToken: wrap((req) =>
      staffQueueService.cancelToken({
        publicId: req.params.publicId,
        establishmentId: req.user.establishment_id,
        reason: req.body?.reason,
        actor: req.user,
      }),
    ),
  };
}
