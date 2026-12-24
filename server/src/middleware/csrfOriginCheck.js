import { AppError } from '../utils/AppError.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractOriginFromReferer(referer) {
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

/**
 * CSRF protection for cookie-authenticated state-changing requests.
 * Validates Origin (or Referer origin fallback) against CLIENT_ORIGIN allowlist.
 */
export function csrfOriginCheck(config) {
  const allowSet = new Set(config.allowedOrigins);

  return function verifyOrigin(req, _res, next) {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
      return next();
    }

    const originHeader = req.headers.origin;
    const refererOrigin = extractOriginFromReferer(req.headers.referer);
    const requestOrigin = (originHeader || refererOrigin || '').replace(/\/+$/, '');

    // If the browser sent an Origin or Referer, it MUST match our allowlist.
    if (requestOrigin) {
      if (!allowSet.has(requestOrigin)) {
        return next(new AppError(403, 'CSRF_ORIGIN_MISMATCH', 'Cross-site request blocked.'));
      }
      return next();
    }

    // In production, block cookie-carrying state-changing requests lacking both Origin & Referer.
    const hasCookieHeader = typeof req.headers.cookie === 'string' && req.headers.cookie.includes(`${config.sessionCookieName}=`);
    if (config.isProduction && hasCookieHeader) {
      return next(new AppError(403, 'CSRF_ORIGIN_REQUIRED', 'Request origin header is required.'));
    }

    return next();
  };
}
