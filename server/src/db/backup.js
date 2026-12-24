import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync, backup } from 'node:sqlite';
import { loadConfig } from '../config/env.js';

function formatTimestamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function cleanupTempArtifacts(tempPath) {
  safeUnlink(tempPath);
  safeUnlink(`${tempPath}-wal`);
  safeUnlink(`${tempPath}-shm`);
}

/**
 * Verifies a SQLite database file opens read-only and passes `PRAGMA integrity_check;`.
 */
export function verifySqliteIntegrity(filePath) {
  const db = new DatabaseSync(filePath, { readOnly: true });
  try {
    const row = db.prepare('PRAGMA integrity_check;').get();
    const result = row ? Object.values(row)[0] : null;
    if (result !== 'ok') {
      throw new Error(`SQLite integrity_check failed: ${result || 'unknown result'}`);
    }
    const migrationTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
      .get();
    return {
      ok: true,
      integrity: result,
      hasSchemaMigrations: Boolean(migrationTable),
    };
  } finally {
    db.close();
    safeUnlink(`${filePath}-wal`);
    safeUnlink(`${filePath}-shm`);
  }
}

function safeUnlink(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // Best-effort cleanup of temp files
  }
}

/**
 * Performs a safe online SQLite backup using Node's built-in `node:sqlite` backup API.
 * Safe while a single Node.js writer is active in WAL mode.
 * Writes to a temp file, verifies PRAGMA integrity_check, then atomically renames into place.
 */
export async function createOnlineBackup({
  sourcePath,
  backupDir,
  outputPath,
  rate = 100,
  requireSchemaMigrations = false,
} = {}) {
  if (!sourcePath || sourcePath === ':memory:') {
    throw new Error('Online backup requires a file-backed source SQLite database path.');
  }
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Source database does not exist: ${sourcePath}`);
  }

  const resolvedSource = path.resolve(sourcePath);
  const resolvedOut = outputPath
    ? path.resolve(outputPath)
    : path.join(
        path.resolve(backupDir || path.join(path.dirname(resolvedSource), 'backups')),
        `queueless-backup-${formatTimestamp()}.sqlite`,
      );

  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  const tempPath = `${resolvedOut}.tmp-${process.pid}-${Date.now()}`;

  let sourceDb = null;
  try {
    sourceDb = new DatabaseSync(resolvedSource, { readOnly: true });
    sourceDb.exec('PRAGMA busy_timeout = 5000;');
    await backup(sourceDb, tempPath, { rate });
    sourceDb.close();
    sourceDb = null;

    // Normalize the backup copy to single-file DELETE journal mode so no -wal/-shm sidecars are required
    const snapDb = new DatabaseSync(tempPath);
    try {
      snapDb.exec('PRAGMA journal_mode = DELETE;');
    } finally {
      snapDb.close();
    }

    const integrity = verifySqliteIntegrity(tempPath);
    if (requireSchemaMigrations && !integrity.hasSchemaMigrations) {
      throw new Error('Backup does not contain QueueLess schema_migrations table.');
    }

    const stats = fs.statSync(tempPath);
    const sha256 = sha256File(tempPath);
    cleanupTempArtifacts(resolvedOut);
    fs.renameSync(tempPath, resolvedOut);

    return {
      sourcePath: resolvedSource,
      backupPath: resolvedOut,
      sizeBytes: stats.size,
      sha256,
      integrity: integrity.integrity,
      hasSchemaMigrations: integrity.hasSchemaMigrations,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    if (sourceDb) {
      try {
        sourceDb.close();
      } catch {
        // Ignore close errors during cleanup
      }
    }
    cleanupTempArtifacts(tempPath);
    throw err;
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--source' && argv[i + 1]) args.source = argv[++i];
    else if (token === '--out' && argv[i + 1]) args.out = argv[++i];
    else if (token === '--dir' && argv[i + 1]) args.dir = argv[++i];
  }
  return args;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const config = loadConfig();
    if (!args.source && config.isRemoteDatabase) {
      throw new Error(
        'Local file backup is only for local SQLite databases. For remote Turso databases, use Turso managed backups / point-in-time recovery.',
      );
    }
    const result = await createOnlineBackup({
      sourcePath: args.source || config.databasePath,
      backupDir: args.dir,
      outputPath: args.out,
    });
    console.log(JSON.stringify({ status: 'ok', ...result }, null, 2));
  } catch (err) {
    console.error(`[QueueLess Backup Error] ${err?.message || err}`);
    process.exit(1);
  }
}
