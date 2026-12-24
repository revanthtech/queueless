import { pathToFileURL } from 'node:url';
import { loadConfig } from '../config/env.js';
import { openDatabase, runInTransaction, closeDatabase } from './client.js';
import { runMigrations } from './migrate.js';

/**
 * Dependency-ordered list of QueueLess tables so foreign-key inserts always succeed cleanly.
 */
export const TABLE_TRANSFER_ORDER = [
  'establishments',
  'departments',
  'services',
  'users',
  'sessions',
  'service_counters',
  'qr_codes',
  'queue_settings',
  'daily_token_sequences',
  'queue_tokens',
  'token_status_history',
  'priority_audit_logs',
  'notifications',
  'service_duration_samples',
];

function buildInsertOrIgnoreSql(table, columns) {
  const placeholders = columns.map(() => '?').join(', ');
  const colList = columns.map((c) => `"${c}"`).join(', ');
  return `INSERT OR IGNORE INTO "${table}" (${colList}) VALUES (${placeholders})`;
}

/**
 * Safely transfers data from a local SQLite database (`file:local.db` or legacy `.sqlite`)
 * into a target libSQL / Turso database without overwriting or destroying existing rows.
 * Verifies row counts and indexes after transfer.
 */
export async function syncDatabaseData({ sourceDb, targetDb, verifyIndexes = true }) {
  await runMigrations(targetDb);

  const report = {
    tables: {},
    indexesVerified: false,
    transferredAt: new Date().toISOString(),
  };

  await runInTransaction(targetDb, async (tx) => {
    for (const table of TABLE_TRANSFER_ORDER) {
      const existsRow = await sourceDb.get(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
        [table],
      );
      if (!existsRow) {
        report.tables[table] = { sourceCount: 0, inserted: 0, targetCount: 0 };
        continue;
      }

      const sourceRows = await sourceDb.all(`SELECT * FROM "${table}"`);
      let inserted = 0;

      if (sourceRows.length > 0) {
        const columns = Object.keys(sourceRows[0]);
        const insertSql = buildInsertOrIgnoreSql(table, columns);
        for (const row of sourceRows) {
          const args = columns.map((col) => row[col]);
          const res = await tx.run(insertSql, args);
          inserted += res.changes;
        }
      }

      const targetCountRow = await tx.get(`SELECT COUNT(*) AS count FROM "${table}"`);
      const targetCount = targetCountRow ? Number(targetCountRow.count) : 0;
      if (targetCount < sourceRows.length) {
        throw new Error(
          `Row count verification failed for table ${table}: source=${sourceRows.length}, target=${targetCount}`,
        );
      }

      report.tables[table] = {
        sourceCount: sourceRows.length,
        inserted,
        targetCount,
      };
    }
  });

  if (verifyIndexes) {
    const srcIdx = await sourceDb.all(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name",
    );
    const tgtIdx = await targetDb.all(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name",
    );
    const tgtSet = new Set(tgtIdx.map((r) => r.name));
    const missing = srcIdx.map((r) => r.name).filter((name) => !tgtSet.has(name));
    if (missing.length > 0) {
      throw new Error(`Target database is missing expected indexes: ${missing.join(', ')}`);
    }
    report.indexesVerified = true;
    report.indexCount = tgtIdx.length;
  }

  return report;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--from' && argv[i + 1]) args.from = argv[++i];
    else if (argv[i] === '--to' && argv[i + 1]) args.to = argv[++i];
  }
  return args;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  const config = loadConfig();
  const sourceUrl = args.from || process.env.SOURCE_DATABASE_URL || 'file:local.db';
  const targetUrl = args.to || process.env.TURSO_DATABASE_URL;
  const targetAuthToken = process.env.TURSO_AUTH_TOKEN || '';

  if (!targetUrl) {
    console.error('[QueueLess Sync Error] Set TURSO_DATABASE_URL (or --to) before running db:sync.');
    process.exit(1);
  }
  if (sourceUrl === targetUrl) {
    console.error('[QueueLess Sync Error] Source and target database URLs must be different.');
    process.exit(1);
  }

  const sourceDb = await openDatabase({ url: sourceUrl });
  const targetDb = await openDatabase({ url: targetUrl, authToken: targetAuthToken });
  try {
    const report = await syncDatabaseData({ sourceDb, targetDb });
    console.log(JSON.stringify({ status: 'ok', target: config.maskedDatabaseUrl, ...report }, null, 2));
  } catch (err) {
    console.error(`[QueueLess Sync Error] ${err?.message || err}`);
    process.exit(1);
  } finally {
    closeDatabase(sourceDb);
    closeDatabase(targetDb);
  }
}
