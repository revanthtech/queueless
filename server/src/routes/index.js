import { Router } from 'express';
import { createHealthRoutes } from './healthRoutes.js';
import { createAuthRoutes } from './authRoutes.js';

export function createApiRouter({ config, checkDb, authService }) {
  const router = Router();
  router.use('/health', createHealthRoutes({ checkDb }));
  if (authService) {
    router.use('/auth', createAuthRoutes({ config, authService }));
  }
  return router;
}
