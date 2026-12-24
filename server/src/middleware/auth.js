import { AppError } from '../utils/AppError.js';
import { parseCookies } from '../utils/cookies.js';

export function attachSession({ config, authService }) {
  return async function resolveRequestSession(req, _res, next) {
    if (!authService) return next();
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[config.sessionCookieName];
    if (!rawToken) return next();

    try {
      const resolved = await authService.resolveSession(rawToken);
      if (resolved) {
        req.user = resolved.user;
        req.sessionToken = rawToken;
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function requireAuth(req, _res, next) {
  if (!req.user) {
    return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.'));
  }
  return next();
}

export function requireRole(...allowedRoles) {
  return function checkRole(req, _res, next) {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission for this action.'));
    }
    return next();
  };
}

/**
 * Enforces single-establishment scoping per Staff/Admin in v1 (ADR-015).
 */
export function requireEstablishmentScope(getTargetEstablishmentId) {
  return function checkScope(req, _res, next) {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.'));
    }
    const targetId = Number(getTargetEstablishmentId(req));
    if (!Number.isInteger(targetId) || targetId !== req.user.establishment_id) {
      return next(
        new AppError(403, 'ESTABLISHMENT_SCOPE_DENIED', 'Access is restricted to your assigned establishment.'),
      );
    }
    return next();
  };
}
