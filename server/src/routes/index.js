import { Router } from 'express';
import { createHealthRoutes } from './healthRoutes.js';
import { createAuthRoutes } from './authRoutes.js';
import { createPublicQrRoutes, createAdminQrRoutes } from './qrRoutes.js';
import { createPublicTokenRoutes, createStaffQueueOpsRoutes } from './tokenRoutes.js';

export function createApiRouter({ config, checkDb, authService, qrService, queueService }) {
  const router = Router();
  router.use('/health', createHealthRoutes({ checkDb }));
  if (authService) {
    router.use('/auth', createAuthRoutes({ config, authService }));
  }
  if (qrService) {
    router.use('/public/qr', createPublicQrRoutes({ qrService }));
    router.use('/admin/qr-codes', createAdminQrRoutes({ qrService }));
  }
  if (queueService) {
    router.use('/public/tokens', createPublicTokenRoutes({ queueService }));
    router.use('/staff', createStaffQueueOpsRoutes({ queueService }));
  }
  return router;
}
