import { Router } from 'express';
import { createAuthController } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export function createAuthRoutes({ config, authService }) {
  const router = Router();
  const controller = createAuthController({ config, authService });

  const loginLimiter = createRateLimiter({
    windowMs: config.loginRateLimitWindowMs,
    maxAttempts: config.loginRateLimitMaxAttempts,
    keyFn: (req) => {
      const emailPart = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      return `${req.ip || 'unknown'}:${emailPart}`;
    },
    code: 'RATE_LIMITED',
    message: 'Too many login attempts. Please wait before trying again.',
  });

  const loginIpLimiter = createRateLimiter({
    windowMs: config.loginRateLimitWindowMs,
    maxAttempts: Math.max(config.loginRateLimitMaxAttempts * 5, 25),
    keyFn: (req) => `login_ip:${req.ip || 'unknown'}`,
    code: 'RATE_LIMITED',
    message: 'Too many login attempts from this network. Please wait before trying again.',
  });

  router.post('/login', loginIpLimiter, loginLimiter, controller.login);
  router.post('/logout', controller.logout);
  router.get('/me', requireAuth, controller.me);

  return router;
}
