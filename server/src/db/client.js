import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Opens a configured SQLite database via Node.js built-in `node:sqlite`.
 * Enforces foreign keys, WAL mode (for file-backed DBs), and busy timeout.
 */
export function openDatabase(databasePath) {
  if (databasePath !== ':memory:') {
    const dir = path.dirname(databasePath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(databasePath);

  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  if (databasePath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }

  return db;
}

/**
 * Executes a short synchronous mutation block inside a SQLite BEGIN IMMEDIATE transaction.
 * Automatically rolls back on any thrown error and rethrows the original error.
 */
export function runInTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn(db);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Preserve the original failure if SQLite already aborted the transaction.
    }
    throw err;
  }
}

export function closeDatabase(db) {
  if (db && typeof db.close === 'function') {
    db.close();
  }
}
