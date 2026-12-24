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

function createMigratedDb() {
  const db = openDatabase(':memory:');
  runMigrations(db);
  return db;
}

test('runMigrations creates all 14 domain tables + schema_migrations and is idempotent', () => {
  const db = createMigratedDb();
  try {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((row) => row.name);
    assert.deepEqual(tables, EXPECTED_TABLES);

    // Second run must be a no-op
    const secondRun = runMigrations(db);
    assert.deepEqual(secondRun, []);

    const health = createHealthRepository(db);
    assert.equal(health.ping(), true);
  } finally {
    closeDatabase(db);
  }
});

test('SQLite enforces foreign keys and CHECK constraints', () => {
  const db = createMigratedDb();
  try {
    const now = new Date().toISOString();
    const fkCheck = db.prepare('PRAGMA foreign_keys').get();
    assert.equal(fkCheck.foreign_keys, 1);

    // Invalid establishment FK on user must fail
    const userRepo = createUserRepository(db);
    assert.throws(() => {
      userRepo.create({
        publicId: 'usr_bad',
        establishmentId: 9999,
        fullName: 'Bad User',
        email: 'bad@example.local',
        passwordHash: 'scrypt:dummy',
        role: 'STAFF',
        now,
      });
    }, /FOREIGN KEY constraint failed/);

    // Invalid role CHECK constraint must fail
    const estRepo = createEstablishmentRepository(db);
    const est = estRepo.create({
      publicId: 'est_1',
      name: 'Test Clinic',
      category: 'CLINIC',
      now,
    });
    assert.throws(() => {
      userRepo.create({
        publicId: 'usr_bad_role',
        establishmentId: est.id,
        fullName: 'Bad Role',
        email: 'role@example.local',
        passwordHash: 'scrypt:dummy',
        role: 'CUSTOMER',
        now,
      });
    }, /CHECK constraint failed/);

    // Invalid QR type must fail
    assert.throws(() => {
      db.prepare(`
        INSERT INTO qr_codes (establishment_id, qr_token, qr_type, label, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(est.id, 'qr_bad_1', 'UNKNOWN_TYPE', 'Bad QR', now);
    }, /CHECK constraint failed/);
  } finally {
    closeDatabase(db);
  }
});

test('runInTransaction commits cleanly and rolls back completely on error', () => {
  const db = createMigratedDb();
  try {
    const now = new Date().toISOString();
    const estRepo = createEstablishmentRepository(db);

    assert.throws(() => {
      runInTransaction(db, () => {
        estRepo.create({
          publicId: 'est_rollback',
          name: 'Should Rollback Clinic',
          category: 'CLINIC',
          now,
        });
        throw new Error('simulated failure mid-transaction');
      });
    }, /simulated failure/);

    assert.equal(estRepo.findByPublicId('est_rollback'), null);

    // Confirm subsequent transaction succeeds cleanly
    const created = runInTransaction(db, () =>
      estRepo.create({
        publicId: 'est_ok',
        name: 'Committed Clinic',
        category: 'HOSPITAL',
        now,
      }),
    );
    assert.equal(created.name, 'Committed Clinic');
    assert.equal(estRepo.findByPublicId('est_ok').public_id, 'est_ok');
  } finally {
    closeDatabase(db);
  }
});

test('queue_tokens enforces unique daily sequence and queue_settings enforces single establishment default', () => {
  const db = createMigratedDb();
  try {
    const now = new Date().toISOString();
    const est = createEstablishmentRepository(db).create({
      publicId: 'est_seq',
      name: 'Sequence Lab',
      category: 'DIAGNOSTIC',
      now,
    });
    const deptId = Number(
      db
        .prepare('INSERT INTO departments (establishment_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
        .run(est.id, 'Lab', now, now).lastInsertRowid,
    );
    const serviceId = Number(
      db
        .prepare(
          'INSERT INTO services (department_id, name, token_prefix, default_service_minutes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(deptId, 'Blood Test', 'LAB', 10, now, now).lastInsertRowid,
    );

    const insertToken = db.prepare(`
      INSERT INTO queue_tokens (
        public_id, tracking_token, establishment_id, service_id,
        service_date, sequence_number, token_code, source, status,
        queue_order_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertToken.run('tok_1', 'trk_1', est.id, serviceId, '2026-12-24', 1, 'LAB-001', 'QR_SELF', 'WAITING', 1, now, now);
    assert.throws(() => {
      insertToken.run('tok_2', 'trk_2', est.id, serviceId, '2026-12-24', 1, 'LAB-001', 'QR_SELF', 'WAITING', 2, now, now);
    }, /UNIQUE constraint failed/);

    // Single establishment-wide queue_settings row (service_id IS NULL)
    const insertSettings = db.prepare(
      'INSERT INTO queue_settings (establishment_id, service_id, updated_at) VALUES (?, ?, ?)',
    );
    insertSettings.run(est.id, null, now);
    assert.throws(() => insertSettings.run(est.id, null, now), /UNIQUE constraint failed/);
  } finally {
    closeDatabase(db);
  }
});

test('sessions cascade delete when user is deleted and store hashed tokens only', () => {
  const db = createMigratedDb();
  try {
    const now = new Date().toISOString();
    const est = createEstablishmentRepository(db).create({
      publicId: 'est_sess',
      name: 'Session Clinic',
      category: 'CLINIC',
      now,
    });
    const user = createUserRepository(db).create({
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
    sessionRepo.create({
      tokenHash,
      userId: user.id,
      expiresAt: '2030-01-01T00:00:00.000Z',
      now,
    });
    assert.ok(sessionRepo.findByTokenHash(tokenHash));

    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    assert.equal(sessionRepo.findByTokenHash(tokenHash), null);
  } finally {
    closeDatabase(db);
  }
});
