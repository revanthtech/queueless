import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { openDatabase, runInTransaction, closeDatabase } from '../../server/src/db/client.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { createHealthRepository } from '../../server/src/repositories/healthRepository.js';
import { createEstablishmentRepository } from '../../server/src/repositories/establishmentRepository.js';
import { createUserRepository } from '../../server/src/repositories/userRepository.js';
import { createSessionRepository } from '../../server/src/repositories/sessionRepository.js';

const EXPECTED_TABLES = [
  'daily_token_sequences',
  'departments',
  'establishments',
  'notifications',
  'priority_audit_logs',
  'qr_codes',
  'queue_settings',
  'queue_tokens',
  'schema_migrations',
  'service_counters',
  'service_duration_samples',
  'services',
  'sessions',
  'token_status_history',
  'users',
];

async function createMigratedDb() {
  const db = await openDatabase(':memory:');
  await runMigrations(db);
  return db;
}

test('runMigrations creates all 14 domain tables + schema_migrations and is idempotent', async () => {
  const db = await createMigratedDb();
  try {
    const tables = (
      await db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    ).map((row) => row.name);
    assert.deepEqual(tables, EXPECTED_TABLES);

    // Second run must be a no-op
    const secondRun = await runMigrations(db);
    assert.deepEqual(secondRun, []);

    const health = createHealthRepository(db);
    assert.equal(await health.ping(), true);
  } finally {
    closeDatabase(db);
  }
});

test('SQLite enforces foreign keys and CHECK constraints', async () => {
  const db = await createMigratedDb();
  try {
    const now = new Date().toISOString();
    const fkCheck = await db.get('PRAGMA foreign_keys');
    assert.equal(Number(fkCheck.foreign_keys), 1);

    const userRepo = createUserRepository(db);
    await assert.rejects(
      () =>
        userRepo.create({
          publicId: 'usr_bad',
          establishmentId: 9999,
          fullName: 'Bad User',
          email: 'bad@example.local',
          passwordHash: 'scrypt:dummy',
          role: 'STAFF',
          now,
        }),
      /FOREIGN KEY constraint failed/i,
    );

    const estRepo = createEstablishmentRepository(db);
    const est = await estRepo.create({
      publicId: 'est_1',
      name: 'Test Clinic',
      category: 'CLINIC',
      now,
    });
    await assert.rejects(
      () =>
        userRepo.create({
          publicId: 'usr_bad_role',
          establishmentId: est.id,
          fullName: 'Bad Role',
          email: 'role@example.local',
          passwordHash: 'scrypt:dummy',
          role: 'CUSTOMER',
          now,
        }),
      /CHECK constraint failed/i,
    );

    await assert.rejects(
      () =>
        db.run(
          'INSERT INTO qr_codes (establishment_id, qr_token, qr_type, label, created_at) VALUES (?, ?, ?, ?, ?)',
          [est.id, 'qr_bad_1', 'UNKNOWN_TYPE', 'Bad QR', now],
        ),
      /CHECK constraint failed/i,
    );
  } finally {
    closeDatabase(db);
  }
});

test('runInTransaction commits cleanly and rolls back completely on error', async () => {
  const db = await createMigratedDb();
  try {
    const now = new Date().toISOString();
    const estRepo = createEstablishmentRepository(db);

    await assert.rejects(
      () =>
        runInTransaction(db, async (tx) => {
          await createEstablishmentRepository(tx).create({
            publicId: 'est_rollback',
            name: 'Should Rollback Clinic',
            category: 'CLINIC',
            now,
          });
          throw new Error('simulated failure mid-transaction');
        }),
      /simulated failure/,
    );

    assert.equal(await estRepo.findByPublicId('est_rollback'), null);

    const created = await runInTransaction(db, async (tx) =>
      createEstablishmentRepository(tx).create({
        publicId: 'est_ok',
        name: 'Committed Clinic',
        category: 'HOSPITAL',
        now,
      }),
    );
    assert.equal(created.name, 'Committed Clinic');
    assert.equal((await estRepo.findByPublicId('est_ok')).public_id, 'est_ok');
  } finally {
    closeDatabase(db);
  }
});

test('queue_tokens enforces unique daily sequence and queue_settings enforces single establishment default', async () => {
  const db = await createMigratedDb();
  try {
    const now = new Date().toISOString();
    const est = await createEstablishmentRepository(db).create({
      publicId: 'est_seq',
      name: 'Sequence Lab',
      category: 'DIAGNOSTIC',
      now,
    });
    const deptRes = await db.run(
      'INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
      [est.id, 'Lab', now, now],
    );
    const svcRes = await db.run(
      'INSERT INTO services (department_id, name, token_prefix, default_service_minutes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [deptRes.lastInsertRowid, 'Blood Test', 'LAB', 10, now, now],
    );

    const insertSql = `
      INSERT INTO queue_tokens (
        public_id, tracking_token, establishment_id, service_id,
        service_date, sequence_number, token_code, source, status,
        queue_order_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    await db.run(insertSql, ['tok_1', 'trk_1', est.id, svcRes.lastInsertRowid, '2026-12-24', 1, 'LAB-001', 'QR_SELF', 'WAITING', 1, now, now]);
    await assert.rejects(
      () => db.run(insertSql, ['tok_2', 'trk_2', est.id, svcRes.lastInsertRowid, '2026-12-24', 1, 'LAB-001', 'QR_SELF', 'WAITING', 2, now, now]),
      /UNIQUE constraint failed/i,
    );

    await db.run('INSERT INTO queue_settings (establishment_id, service_id, updated_at) VALUES (?, ?, ?)', [est.id, null, now]);
    await assert.rejects(
      () => db.run('INSERT INTO queue_settings (establishment_id, service_id, updated_at) VALUES (?, ?, ?)', [est.id, null, now]),
      /UNIQUE constraint failed/i,
    );
  } finally {
    closeDatabase(db);
  }
});

test('sessions cascade delete when user is deleted and store hashed tokens only', async () => {
  const db = await createMigratedDb();
  try {
    const now = new Date().toISOString();
    const est = await createEstablishmentRepository(db).create({
      publicId: 'est_sess',
      name: 'Session Clinic',
      category: 'CLINIC',
      now,
    });
    const user = await createUserRepository(db).create({
      publicId: 'usr_sess',
      establishmentId: est.id,
      fullName: 'Nurse Test',
      email: 'nurse@example.local',
      passwordHash: 'scrypt:hashed',
      role: 'STAFF',
      now,
    });
    const sessionRepo = createSessionRepository(db);
    const tokenHash = crypto.createHash('sha256').update('random-token').digest('hex');
    await sessionRepo.create({
      tokenHash,
      userId: user.id,
      expiresAt: '2030-01-01T00:00:00.000Z',
      now,
    });
    assert.ok(await sessionRepo.findByTokenHash(tokenHash));

    await db.run('DELETE FROM users WHERE id = ?', [user.id]);
    assert.equal(await sessionRepo.findByTokenHash(tokenHash), null);
  } finally {
    closeDatabase(db);
  }
});
