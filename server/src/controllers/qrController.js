export function createQrController({ qrService }) {
  return {
    getPublicRegistrationQr(req, res, next) {
      try {
        const payload = qrService.getRegistrationPayload(req.params.qrToken);
        return res.status(200).json({ data: payload });
      } catch (err) {
        return next(err);
      }
    },

    async listAdminQrCodes(req, res, next) {
      try {
        const includeImages = req.query.include_images === 'true';
        const format = ['svg', 'data_url', 'both'].includes(req.query.format)
          ? req.query.format
          : 'both';
        const list = await qrService.listAdminQrCodes({
          establishmentId: req.user.establishment_id,
          includeImages,
          format,
        });
        return res.status(200).json({ data: list });
      } catch (err) {
        return next(err);
      }
    },

    async createAdminQrCode(req, res, next) {
      try {
        const format = ['svg', 'data_url', 'both'].includes(req.body?.format)
          ? req.body.format
          : 'both';
        const qr = await qrService.createAdminQrCode({
          establishmentId: req.user.establishment_id,
          createdByUserId: req.user.id,
          qrType: req.body?.qr_type,
          label: req.body?.label,
          departmentId: req.body?.department_id,
          serviceId: req.body?.service_id,
          expiresAt: req.body?.expires_at,
          format,
        });
        return res.status(201).json({ data: qr });
      } catch (err) {
        return next(err);
      }
    },

    async rotateAdminQrCode(req, res, next) {
      try {
        const format = ['svg', 'data_url', 'both'].includes(req.body?.format)
          ? req.body.format
          : 'both';
        const qr = await qrService.rotateAdminQrCode({
          id: req.params.id,
          establishmentId: req.user.establishment_id,
          createdByUserId: req.user.id,
          format,
        });
        return res.status(201).json({ data: qr });
      } catch (err) {
        return next(err);
      }
    },

    revokeAdminQrCode(req, res, next) {
      try {
        const qr = qrService.revokeAdminQrCode({
          id: req.params.id,
          establishmentId: req.user.establishment_id,
        });
        return res.status(200).json({ data: qr });
      } catch (err) {
        return next(err);
      }
    },
  };
}
