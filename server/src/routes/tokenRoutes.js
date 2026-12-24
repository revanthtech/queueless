import { Router } from 'express';
import { createTokenController } from '../controllers/tokenController.js';
import { requireRole } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export function createPublicTokenRoutes({ queueService }) {
  const router = Router();
  const controller = createTokenController({ queueService });

  const registerLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxAttempts: 20,
    keyFn: (req) => `tok_reg:${req.ip || 'unknown'}`,
    message: 'Too many token requests from this device. Please wait a moment.',
  });

  const verifyLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxAttempts: 30,
    keyFn: (req) => `tok_verify:${req.ip || 'unknown'}`,
    message: 'Too many arrival verification attempts. Please wait a moment.',
  });

  const prefLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxAttempts: 30,
    keyFn: (req) => `tok_pref:${req.ip || 'unknown'}`,
    message: 'Too many preference updates. Please wait a moment.',
  });

  const readLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxAttempts: 120,
    keyFn: (req) => `tok_read:${req.ip || 'unknown'}`,
    message: 'Too many token tracking requests. Please wait a moment.',
  });

  router.post('/', registerLimiter, controller.registerToken);
  router.get('/:trackingToken', readLimiter, controller.getCustomerToken);
  router.patch('/:trackingToken/preferences', prefLimiter, controller.updatePreferences);
  router.post('/:trackingToken/verify-arrival', verifyLimiter, controller.verifyArrival);

  return router;
}

import { createStaffController } from '../controllers/staffController.js';

export function createStaffQueueOpsRoutes({ queueService, staffQueueService = null }) {
  const router = Router();
  const controller = createTokenController({ queueService });

  router.use(requireRole('STAFF', 'ADMIN'));
  router.post('/services/:serviceId/delay', controller.applyServiceDelay);
  router.patch('/tokens/:publicId/priority', controller.updateTokenPriority);

  if (staffQueueService) {
    const staffController = createStaffController({ staffQueueService });
    router.get('/services', staffController.getServices);
    router.get('/services/:serviceId/queue', staffController.getServiceQueue);
    router.patch('/counters/:counterId/status', staffController.updateCounterStatus);
    router.post('/services/:serviceId/tokens/walk-in', staffController.createWalkIn);
    router.post('/services/:serviceId/call-next', staffController.callNext);
    router.post('/tokens/:publicId/verify-arrival', staffController.manualVerifyArrival);
    router.post('/tokens/:publicId/call', staffController.callSpecific);
    router.post('/tokens/:publicId/start-service', staffController.startService);
    router.post('/tokens/:publicId/complete', staffController.completeService);
    router.post('/tokens/:publicId/mark-absent', staffController.markAbsent);
    router.post('/tokens/:publicId/requeue', staffController.requeue);
    router.post('/tokens/:publicId/mark-missed', staffController.markMissed);
    router.post('/tokens/:publicId/cancel', staffController.cancelToken);
  }

  return router;
}
