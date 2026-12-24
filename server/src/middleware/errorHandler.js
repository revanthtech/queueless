import { AppError } from '../utils/AppError.js';

export function notFoundHandler(_req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', 'The requested API endpoint does not exist.'));
}

export function errorHandler(config) {
  return function handleError(err, _req, res, _next) {
    // Handle Express JSON body-parser errors cleanly
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: {
          code: 'INVALID_JSON',
          message: 'Request body must be valid JSON.',
        },
      });
    }

    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body exceeds the allowed size limit.',
        },
      });
    }

    if (err instanceof AppError) {
      const payload = {
        code: err.code,
        message: err.message,
      };
      if (err.details !== undefined) {
        payload.details = err.details;
      }
      return res.status(err.statusCode).json({ error: payload });
    }

    // Unexpected error — never leak stack traces or internal details to clients
    if (config.logLevel !== 'silent') {
      console.error('[QueueLess Server Error]', err?.message || err);
    }

    return res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected server error occurred.',
      },
    });
  };
}
