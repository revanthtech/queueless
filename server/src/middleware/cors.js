import { AppError } from '../utils/AppError.js';

/**
 * Strict CORS allowlist supporting credentialed HttpOnly cookies.
 */
export function corsMiddleware(config) {
  const allowSet = new Set(config.allowedOrigins);

  return function handleCors(req, res, next) {
    const origin = req.headers.origin;
    if (origin) {
      const normalized = origin.replace(/\/+$/, '');
      if (allowSet.has(normalized)) {
        res.setHeader('Access-Control-Allow-Origin', normalized);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,X-Requested-With');
      } else if (req.method === 'OPTIONS') {
        return next(new AppError(403, 'CORS_ORIGIN_DENIED', 'Origin is not allowed by CORS policy.'));
      }
    }

    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  };
}
