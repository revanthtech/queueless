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
import { createPredictionRepository } from './repositories/predictionRepository.js';
import { createStaffRepository } from './repositories/staffRepository.js';
import { createAdminRepository } from './repositories/adminRepository.js';
import { createAuthService } from './services/authService.js';
import { createQrService } from './services/qrService.js';
import { createQueueService } from './services/queueService.js';
import { createStaffQueueService } from './services/staffQueueService.js';
import { createAdminService } from './services/adminService.js';
import { createSocketServer } from './realtime/socketServer.js';
import { createApp } from './app.js';

const config = loadConfig();
const db = await openDatabase({
  url: config.databaseUrl,
  authToken: config.databaseAuthToken,
});

const appliedMigrations = await runMigrations(db);
if (appliedMigrations.length > 0) {
  console.log(`Applied libSQL migrations (${config.maskedDatabaseUrl}): ${appliedMigrations.join(', ')}`);
}

const healthRepo = createHealthRepository(db);
const userRepo = createUserRepository(db);
const sessionRepo = createSessionRepository(db);
const qrRepo = createQrRepository(db);
const serviceRepo = createServiceRepository(db);
const tokenRepo = createTokenRepository(db);
const predictionRepo = createPredictionRepository(db);
const staffRepo = createStaffRepository(db);
const adminRepo = createAdminRepository(db);

const authService = createAuthService({ config, userRepo, sessionRepo });
const qrService = createQrService({ config, db, qrRepo, serviceRepo });

// Deferred emitter bridge so queueService/staffQueueService and Socket.IO share the same DTO builder
let activeEmitter = null;
const emitterProxy = {
  async emitTokenMutation(payload) {
    if (activeEmitter) await activeEmitter.emitTokenMutation(payload);
  },
  emitPriorityAlert(payload) {
    if (activeEmitter) activeEmitter.emitPriorityAlert(payload);
  },
  emitCounterUpdated(payload) {
    if (activeEmitter) activeEmitter.emitCounterUpdated(payload);
  },
};

const queueService = createQueueService({
  db,
  qrService,
  serviceRepo,
  tokenRepo,
  predictionRepo,
  realtimeEmitter: emitterProxy,
});

const staffQueueService = createStaffQueueService({
  db,
  staffRepo,
  serviceRepo,
  tokenRepo,
  predictionRepo,
  queueService,
  realtimeEmitter: emitterProxy,
});

const adminService = createAdminService({
  adminRepo,
  serviceRepo,
  userRepo,
  sessionRepo,
});

const app = createApp(config, {
  checkDb: () => healthRepo.ping(),
  authService,
  qrService,
  queueService,
  staffQueueService,
  adminService,
});
const server = http.createServer(app);

const realtime = createSocketServer({
  httpServer: server,
  config,
  authService,
  serviceRepo,
  tokenRepo,
  getCustomerTokenDto: (row) => queueService.buildCustomerTokenDto(row),
});
activeEmitter = realtime.emitter;

server.listen(config.port, () => {
  const mode = config.isRemoteDatabase ? 'Turso/remote' : 'local SQLite';
  console.log(
    `QueueLess server listening on http://localhost:${config.port} (${config.nodeEnv}, db=${mode}: ${config.maskedDatabaseUrl})`,
  );
});

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down gracefully...`);
  await realtime.close();
  server.closeAllConnections?.();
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
