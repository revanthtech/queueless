import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { securityHeaders } from './middleware/securityHeaders.js';
import { corsMiddleware } from './middleware/cors.js';
import { csrfOriginCheck } from './middleware/csrfOriginCheck.js';
import { attachSession } from './middleware/auth.js';
import { requestLogger } from './middleware/requestLogger.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { createApiRouter } from './routes/index.js';

function isReservedServerPath(reqPath) {
  return (
    reqPath === '/api' ||
    reqPath.startsWith('/api/') ||
    reqPath === '/socket.io' ||
    reqPath.startsWith('/socket.io/')
  );
}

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

  // Production single-service static hosting of the built React SPA (`client/dist`).
  // Never intercepts `/api/*`, `/socket.io/*`, or missing hashed `/assets/*` files.
  const indexHtmlPath = config.clientDistDir ? path.join(config.clientDistDir, 'index.html') : '';
  if (config.serveClient && indexHtmlPath && fs.existsSync(indexHtmlPath)) {
    app.use(
      express.static(config.clientDistDir, {
        index: false,
        dotfiles: 'ignore',
        fallthrough: true,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );

    app.get('*', (req, res, next) => {
      if (isReservedServerPath(req.path) || req.path.startsWith('/assets/')) {
        return next();
      }
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(indexHtmlPath);
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler(config));

  return app;
}
