import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config/env.js';
import { createOnlineBackup, verifySqliteIntegrity } from './backup.js';

function formatTimestamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

function safeUnlink(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Safely restores a verified SQLite backup to targetPath.
 * - Never touches targetPath unless backupPath exists and passes PRAGMA integrity_check.
 * - Refuses to overwrite an existing targetPath unless force === true.
 * - Automatically creates a timestamped safety copy of an existing target DB before swapping.
 * - Stages to a temp sibling file and atomically renames into place; cleans up temp files on error.
 */
export async function restoreBackup({
  backupPath,
  targetPath,
  force = false,
  createSafetyCopy = true,
  requireSchemaMigrations = false,
} = {}) {
  if (!backupPath) {
    throw new Error('backupPath (--from) is required.');
  }
  if (!targetPath || targetPath === ':memory:') {
    throw new Error('A file-backed targetPath (--target or DATABASE_PATH) is required.');
  }

  const resolvedBackup = path.resolve(backupPath);
  const resolvedTarget = path.resolve(targetPath);

  if (!fs.existsSync(resolvedBackup)) {
    throw new Error(`Backup file does not exist: ${resolvedBackup}`);
  }
  if (resolvedBackup === resolvedTarget) {
    throw new Error('Backup path and target path must be different files.');
  }

  // Validate backup BEFORE modifying anything on disk
  let sourceCheck;
  try {
    sourceCheck = verifySqliteIntegrity(resolvedBackup);
  } catch (err) {
    throw new Error(`Refusing to restore invalid or corrupt backup: ${err?.message || err}`);
  }
  if (requireSchemaMigrations && !sourceCheck.hasSchemaMigrations) {
    throw new Error('Refusing to restore backup: missing QueueLess schema_migrations table.');
  }

  const targetExists = fs.existsSync(resolvedTarget);
  if (targetExists && !force) {
    throw new Error(
      `Target database already exists at ${resolvedTarget}. Refusing to overwrite without --force.`,
    );
  }

  fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true });

  let safetyBackupPath = null;
  if (targetExists && createSafetyCopy) {
    safetyBackupPath = `${resolvedTarget}.pre-restore-${formatTimestamp()}.sqlite`;
    await createOnlineBackup({
      sourcePath: resolvedTarget,
      outputPath: safetyBackupPath,
    });
  }

  const stagedPath = `${resolvedTarget}.restoring-${process.pid}-${Date.now()}`;
  try {
    fs.copyFileSync(resolvedBackup, stagedPath);
    const stagedCheck = verifySqliteIntegrity(stagedPath);
    if (requireSchemaMigrations && !stagedCheck.hasSchemaMigrations) {
      throw new Error('Staged restore file missing schema_migrations table.');
    }

    // Remove stale WAL/SHM sidecars only immediately prior to atomic swap
    safeUnlink(`${resolvedTarget}-wal`);
    safeUnlink(`${resolvedTarget}-shm`);
    fs.renameSync(stagedPath, resolvedTarget);

    const finalCheck = verifySqliteIntegrity(resolvedTarget);
    return {
      backupPath: resolvedBackup,
      targetPath: resolvedTarget,
      safetyBackupPath,
      integrity: finalCheck.integrity,
      hasSchemaMigrations: finalCheck.hasSchemaMigrations,
      restoredAt: new Date().toISOString(),
    };
  } catch (err) {
    safeUnlink(stagedPath);
    safeUnlink(`${stagedPath}-wal`);
    safeUnlink(`${stagedPath}-shm`);
    throw err;
  }
}

function parseArgs(argv) {
  const args = { force: false, noSafetyCopy: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--from' && argv[i + 1]) args.from = argv[++i];
    else if (token === '--target' && argv[i + 1]) args.target = argv[++i];
    else if (token === '--force') args.force = true;
    else if (token === '--no-safety-copy') args.noSafetyCopy = true;
  }
  return args;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const config = loadConfig();
    if (!args.target && config.isRemoteDatabase) {
      throw new Error(
        'Local file restore is only for local SQLite databases. To transfer local data into Turso safely, use `npm run db:sync`.',
      );
    }
    const result = await restoreBackup({
      backupPath: args.from,
      targetPath: args.target || config.databasePath,
      force: args.force,
      createSafetyCopy: !args.noSafetyCopy,
    });
    console.log(JSON.stringify({ status: 'ok', ...result }, null, 2));
  } catch (err) {
    console.error(`[QueueLess Restore Error] ${err?.message || err}`);
    process.exit(1);
  }
}
