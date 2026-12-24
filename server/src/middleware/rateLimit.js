import { AppError } from '../utils/AppError.js';

/**
 * Lightweight in-memory sliding-window rate limiter keyed by client IP (and optional body email).
 * Automatically prunes expired buckets to keep memory bounded.
 */
export function createRateLimiter({ windowMs, maxAttempts, keyFn, code = 'RATE_LIMITED', message }) {
  const buckets = new Map();
  let lastPrune = Date.now();

  return function rateLimit(req, res, next) {
    const now = Date.now();

    if (now - lastPrune > windowMs) {
      for (const [k, entry] of buckets.entries()) {
        if (entry.resetAt <= now) {
          buckets.delete(k);
        }
      }
      lastPrune = now;
    }

    const key = keyFn ? keyFn(req) : req.ip || 'unknown';
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > maxAttempts) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return next(
        new AppError(
          429,
          code,
          message || 'Too many requests. Please wait before trying again.',
        ),
      );
    }

    return next();
  };
}
