import express from 'express';
import { securityHeaders } from './middleware/securityHeaders.js';
import { corsMiddleware } from './middleware/cors.js';
import { csrfOriginCheck } from './middleware/csrfOriginCheck.js';
import { attachSession } from './middleware/auth.js';
import { requestLogger } from './middleware/requestLogger.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { createApiRouter } from './routes/index.js';

/**
 * Builds the Express application without binding a port so tests can mount it ephemerally.
 */
export function createApp(config, options = {}) {
  const app = express();
  app.disable('x-powered-by');

  if (config.trustProxy) {
    app.set('trust proxy', config.trustProxy);
  }

  app.use(securityHeaders(config));
  app.use(corsMiddleware(config));
  app.use(requestLogger(config));
  app.use(express.json({ limit: '100kb' }));
  app.use(csrfOriginCheck(config));
  app.use(attachSession({ config, authService: options.authService }));

  app.use(
    '/api/v1',
    createApiRouter({
      config,
      checkDb: options.checkDb,
      authService: options.authService,
      qrService: options.qrService,
      queueService: options.queueService,
      staffQueueService: options.staffQueueService,
      adminService: options.adminService,
    }),
  );

  if (typeof options.registerTestRoutes === 'function') {
    options.registerTestRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(errorHandler(config));

  return app;
}
