import { Router } from 'express';
import { createHealthController } from '../controllers/healthController.js';

export function createHealthRoutes({ checkDb }) {
  const router = Router();
  router.get('/', createHealthController({ checkDb }));
  return router;
}
