import http from 'node:http';
import { loadConfig } from './config/env.js';
import { openDatabase, closeDatabase } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { createHealthRepository } from './repositories/healthRepository.js';
import { createApp } from './app.js';

const config = loadConfig();
const db = openDatabase(config.databasePath);
const appliedMigrations = runMigrations(db);
if (appliedMigrations.length > 0) {
  console.log(`Applied SQLite migrations: ${appliedMigrations.join(', ')}`);
}

const healthRepo = createHealthRepository(db);
const app = createApp(config, {
  checkDb: () => healthRepo.ping(),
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
