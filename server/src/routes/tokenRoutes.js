import { Router } from 'express';
import { createTokenController } from '../controllers/tokenController.js';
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

  router.post('/', registerLimiter, controller.registerToken);
  router.get('/:trackingToken', controller.getCustomerToken);
  router.post('/:trackingToken/verify-arrival', verifyLimiter, controller.verifyArrival);

  return router;
}
