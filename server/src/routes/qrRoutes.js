import { Router } from 'express';
import { createQrController } from '../controllers/qrController.js';
import { requireRole } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export function createPublicQrRoutes({ qrService }) {
  const router = Router();
  const controller = createQrController({ qrService });

  const qrReadLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxAttempts: 60,
    keyFn: (req) => `qr_read:${req.ip || 'unknown'}`,
    message: 'Too many QR validation requests. Please wait a moment.',
  });

  router.get('/:qrToken', qrReadLimiter, controller.getPublicRegistrationQr);
  return router;
}

export function createAdminQrRoutes({ qrService }) {
  const router = Router();
  const controller = createQrController({ qrService });

  router.use(requireRole('ADMIN'));
  router.get('/', controller.listAdminQrCodes);
  router.post('/', controller.createAdminQrCode);
  router.post('/:id/rotate', controller.rotateAdminQrCode);
  router.patch('/:id/revoke', controller.revokeAdminQrCode);

  return router;
}
