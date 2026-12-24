export function createTokenController({ queueService }) {
  return {
    async registerToken(req, res, next) {
      try {
        const result = await queueService.registerToken({
          qrToken: req.body?.qr_token,
          serviceId: req.body?.service_id,
          customerName: req.body?.customer_name,
          travelTimeBufferMinutes: req.body?.travel_time_buffer_minutes,
          idempotencyKey: req.body?.idempotency_key,
        });
        const statusCode = result.duplicate ? 200 : 201;
        return res.status(statusCode).json({
          data: result.token,
          meta: { duplicate: result.duplicate },
        });
      } catch (err) {
        return next(err);
      }
    },

    async getCustomerToken(req, res, next) {
      try {
        const token = await queueService.getCustomerToken(req.params.trackingToken);
        return res.status(200).json({ data: token });
      } catch (err) {
        return next(err);
      }
    },

    async verifyArrival(req, res, next) {
      try {
        const result = await queueService.verifyArrival({
          rawTrackingToken: req.params.trackingToken,
          qrToken: req.body?.qr_token,
        });
        return res.status(200).json({ data: result });
      } catch (err) {
        return next(err);
      }
    },

    async updatePreferences(req, res, next) {
      try {
        const token = await queueService.updateCustomerPreferences({
          rawTrackingToken: req.params.trackingToken,
          travelTimeBufferMinutes: req.body?.travel_time_buffer_minutes,
        });
        return res.status(200).json({ data: token });
      } catch (err) {
        return next(err);
      }
    },

    async applyServiceDelay(req, res, next) {
      try {
        const result = await queueService.applyServiceDelay({
          serviceId: req.params.serviceId,
          establishmentId: req.user.establishment_id,
          delayMinutes: req.body?.delay_minutes,
          delayReason: req.body?.delay_reason,
        });
        return res.status(200).json({ data: result });
      } catch (err) {
        return next(err);
      }
    },

    async updateTokenPriority(req, res, next) {
      try {
        const result = await queueService.updateTokenPriority({
          publicId: req.params.publicId,
          establishmentId: req.user.establishment_id,
          newPriority: req.body?.priority_level,
          reasonCategory: req.body?.reason_category,
          reasonNote: req.body?.reason_note,
          actor: req.user,
        });
        return res.status(200).json({ data: result });
      } catch (err) {
        return next(err);
      }
    },
  };
}
