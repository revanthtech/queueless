import http from 'node:http';
import { loadConfig } from './config/env.js';
import { openDatabase, closeDatabase } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { createHealthRepository } from './repositories/healthRepository.js';
import { createUserRepository } from './repositories/userRepository.js';
import { createSessionRepository } from './repositories/sessionRepository.js';
import { createQrRepository } from './repositories/qrRepository.js';
import { createServiceRepository } from './repositories/serviceRepository.js';
import { createTokenRepository } from './repositories/tokenRepository.js';
import { createAuthService } from './services/authService.js';
import { createQrService } from './services/qrService.js';
import { createQueueService } from './services/queueService.js';
import { createApp } from './app.js';

const config = loadConfig();
const db = openDatabase(config.databasePath);
const appliedMigrations = runMigrations(db);
if (appliedMigrations.length > 0) {
  console.log(`Applied SQLite migrations: ${appliedMigrations.join(', ')}`);
}

const healthRepo = createHealthRepository(db);
const userRepo = createUserRepository(db);
const sessionRepo = createSessionRepository(db);
const qrRepo = createQrRepository(db);
const serviceRepo = createServiceRepository(db);
const tokenRepo = createTokenRepository(db);
const authService = createAuthService({ config, userRepo, sessionRepo });
const qrService = createQrService({ config, db, qrRepo, serviceRepo });
const queueService = createQueueService({ db, qrService, serviceRepo, tokenRepo });

const app = createApp(config, {
  checkDb: () => healthRepo.ping(),
  authService,
  qrService,
  queueService,
});
const server = http.createServer(app);

server.listen(config.port, () => {
  console.log(`QueueLess server listening on http://localhost:${config.port} (${config.nodeEnv})`);
});

function shutdown(signal) {
  console.log(`Received ${signal}; shutting down gracefully...`);
  server.close(() => {
    closeDatabase(db);
    process.exit(0);
  });
  setTimeout(() => {
    closeDatabase(db);
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
