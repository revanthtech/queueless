import { Router } from 'express';
import { createHealthRoutes } from './healthRoutes.js';
import { createAuthRoutes } from './authRoutes.js';
import { createPublicQrRoutes, createAdminQrRoutes } from './qrRoutes.js';

export function createApiRouter({ config, checkDb, authService, qrService }) {
  const router = Router();
  router.use('/health', createHealthRoutes({ checkDb }));
  if (authService) {
    router.use('/auth', createAuthRoutes({ config, authService }));
  }
  if (qrService) {
    router.use('/public/qr', createPublicQrRoutes({ qrService }));
    router.use('/admin/qr-codes', createAdminQrRoutes({ qrService }));
  }
  return router;
}
