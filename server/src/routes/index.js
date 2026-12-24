import { Router } from 'express';
import { createHealthRoutes } from './healthRoutes.js';

export function createApiRouter({ checkDb }) {
  const router = Router();
  router.use('/health', createHealthRoutes({ checkDb }));
  return router;
}
