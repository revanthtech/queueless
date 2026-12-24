import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { isRemoteDatabaseUrl, maskDatabaseUrl, normalizeDatabaseUrl } from '../config/env.js';

/**
 * Converts a @libsql/client Row object (array + named properties) into a plain JS object.
 */
function toPlainRow(row) {
  if (!row) return null;
  const out = {};
  for (const key of Object.keys(row)) {
    // @libsql/client rows expose column names alongside numeric string keys — skip numeric indices
    if (/^\d+$/.test(key)) continue;
    const val = row[key];
    out[key] = typeof val === 'bigint' ? Number(val) : val;
  }
  return out;
}

function isTransientDbError(err) {
  const msg = `${err?.code || ''} ${err?.message || ''}`.toLowerCase();
  return (
    msg.includes('sqlite_busy') ||
    msg.includes('sqlite_locked') ||
    msg.includes('database is locked') ||
    msg.includes('database table is locked') ||
    msg.includes('transaction conflict') ||
    msg.includes('busy')
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildExecutor(target, meta) {
  async function execute(sql, args = []) {
    if (typeof sql === 'object' && sql !== null) {
      return target.execute(sql);
    }
    return target.execute({ sql, args });
  }

  async function get(sql, args = []) {
    const res = await execute(sql, args);
    return res.rows.length > 0 ? toPlainRow(res.rows[0]) : null;
  }

  async function all(sql, args = []) {
    const res = await execute(sql, args);
    return res.rows.map(toPlainRow);
  }

  async function run(sql, args = []) {
    const res = await execute(sql, args);
    return {
      lastInsertRowid: res.lastInsertRowid !== undefined && res.lastInsertRowid !== null
        ? Number(res.lastInsertRowid)
        : null,
      changes: Number(res.rowsAffected || 0),
      rows: res.rows ? res.rows.map(toPlainRow) : [],
    };
  }

  async function executeMultiple(sql) {
    return target.executeMultiple(sql);
  }

  return {
    ...meta,
    execute,
    get,
    all,
    run,
    executeMultiple,
  };
}

/**
 * Opens a unified async @libsql/client connection supporting:
 * - Local SQLite (`file:local.db` or `:memory:`)
 * - Remote Turso (`libsql://...` / `https://...` with `authToken`)
 *
 * Configures foreign keys, WAL mode (for file-backed local SQLite), and busy timeout.
 * Never logs or exposes `authToken`.
 */
export async function openDatabase(target, options = {}) {
  const rawUrl = typeof target === 'string' ? target : target?.url;
  const authToken = typeof target === 'object' && target !== null
    ? target.authToken || options.authToken || ''
    : options.authToken || '';

  const url = normalizeDatabaseUrl(rawUrl || ':memory:');
  const remote = isRemoteDatabaseUrl(url);

  if (!remote && url !== ':memory:') {
    const filePath = path.resolve(url.slice(5));
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }

  const clientConfig = remote && authToken ? { url, authToken } : { url };
  const client = createClient(clientConfig);

  // For local SQLite (`file:` / `:memory:`), serialize ALL operations (reads and write transactions)
  // through a single FIFO queue so single-connection libSQL clients never throw TRANSACTION_ACTIVE or SQLITE_BUSY.
  // Remote Turso deployments run reads concurrently and serialize/retry explicit write transactions.
  let opChain = Promise.resolve();
  const meta = {
    client,
    url: maskDatabaseUrl(url),
    rawUrl: url,
    isRemote: remote,
    isTransaction: false,
  };

  function enqueueLocal(fn) {
    if (remote) return fn();
    const run = opChain.then(fn, fn);
    opChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  const base = buildExecutor(
    {
      execute(stmt) {
        return enqueueLocal(() => client.execute(stmt));
      },
      executeMultiple(sql) {
        return enqueueLocal(() => client.executeMultiple(sql));
      },
    },
    meta,
  );

  async function verifyForeignKeys() {
    const row = await base.get('PRAGMA foreign_keys;');
    const val = row ? Number(Object.values(row)[0]) : 0;
    if (val !== 1) {
      throw new Error(`SQLite foreign_keys enforcement is NOT active (got ${val}).`);
    }
    return true;
  }

  async function configurePragmas() {
    await base.execute('PRAGMA foreign_keys = ON;');
    if (!remote) {
      await base.execute('PRAGMA busy_timeout = 5000;');
      if (url !== ':memory:') {
        await base.execute('PRAGMA journal_mode = WAL;');
        await base.execute('PRAGMA synchronous = NORMAL;');
      }
      await verifyForeignKeys();
    }
  }

  try {
    await configurePragmas();
  } catch (err) {
    try {
      client.close();
    } catch {
      // Ignore close error during startup failure
    }
    throw err;
  }

  function runSerializedWrite(fn, txOptions = {}) {
    const maxRetries = txOptions.maxRetries ?? 8;
    const executeTx = async () => {
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        const tx = await client.transaction('write');
        const txWrapper = buildExecutor(tx, {
          ...meta,
          isTransaction: true,
        });
        let committed = false;
        try {
          const result = await fn(txWrapper);
          await tx.commit();
          committed = true;
          return result;
        } catch (err) {
          if (!committed) {
            try {
              await tx.rollback();
            } catch {
              // Preserve the original failure if libSQL already aborted the transaction
            }
          }
          if (attempt < maxRetries && isTransientDbError(err)) {
            await sleep(5 * (attempt + 1) + Math.floor(Math.random() * 15));
            continue;
          }
          throw err;
        } finally {
          try {
            tx.close();
          } catch {
            // Ignore close errors after commit/rollback
          }
        }
      }
      throw new Error('Write transaction exhausted retry attempts.');
    };

    const run = opChain.then(executeTx, executeTx);
    opChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  return {
    ...base,
    verifyForeignKeys,
    transaction(fn, txOptions) {
      return runSerializedWrite(fn, txOptions);
    },
    close() {
      if (typeof client.close === 'function') {
        client.close();
      }
    },
  };
}

/**
 * Executes an async mutation block inside an explicit @libsql/client write transaction.
 * Safely reuses an existing transaction handle if called nested (prevents deadlocks).
 */
export async function runInTransaction(db, fn, options = {}) {
  if (db?.isTransaction) {
    return fn(db);
  }
  if (typeof db?.transaction === 'function') {
    return db.transaction(fn, options);
  }
  throw new Error('Invalid database handle passed to runInTransaction.');
}

export function closeDatabase(db) {
  if (db && typeof db.close === 'function') {
    db.close();
  }
}
