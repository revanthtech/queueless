export function createTokenController({ queueService }) {
  return {
    registerToken(req, res, next) {
      try {
        const result = queueService.registerToken({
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

    getCustomerToken(req, res, next) {
      try {
        const token = queueService.getCustomerToken(req.params.trackingToken);
        return res.status(200).json({ data: token });
      } catch (err) {
        return next(err);
      }
    },

    verifyArrival(req, res, next) {
      try {
        const result = queueService.verifyArrival({
          rawTrackingToken: req.params.trackingToken,
          qrToken: req.body?.qr_token,
        });
        return res.status(200).json({ data: result });
      } catch (err) {
        return next(err);
      }
    },
  };
}
