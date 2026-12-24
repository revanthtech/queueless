import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { loadConfig } from '../config/env.js';
import { openDatabase, runInTransaction, closeDatabase } from './client.js';
import { runMigrations } from './migrate.js';
import { createEstablishmentRepository } from '../repositories/establishmentRepository.js';
import { createUserRepository } from '../repositories/userRepository.js';
import { hashPassword } from '../services/passwordService.js';

function assertStrongSeedPassword(value, varName) {
  if (!value || value.length < 8 || value.includes('CHANGE_ME')) {
    throw new Error(
      `Set a valid ${varName} (at least 8 characters, not the placeholder) in environment before running db:seed.`,
    );
  }
}

/**
 * Opt-in idempotent development seed script.
 * Never commits or hardcodes real credentials; reads bootstrap values from environment.
 */
export async function seedDatabase(db, options = {}) {
  const estName = options.establishmentName || process.env.SEED_ESTABLISHMENT_NAME || 'Alderwood Health Clinic';
  const adminEmail = (options.adminEmail || process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = options.adminPassword || process.env.SEED_ADMIN_PASSWORD || '';
  const staffEmail = (options.staffEmail || process.env.SEED_STAFF_EMAIL || '').trim().toLowerCase();
  const staffPassword = options.staffPassword || process.env.SEED_STAFF_PASSWORD || '';

  if (!adminEmail || !staffEmail) {
    throw new Error('Set SEED_ADMIN_EMAIL and SEED_STAFF_EMAIL before running db:seed.');
  }
  assertStrongSeedPassword(adminPassword, 'SEED_ADMIN_PASSWORD');
  assertStrongSeedPassword(staffPassword, 'SEED_STAFF_PASSWORD');

  const now = new Date().toISOString();
  const adminHash = await hashPassword(adminPassword);
  const staffHash = await hashPassword(staffPassword);

  return runInTransaction(db, async (tx) => {
    const estRepo = createEstablishmentRepository(tx);
    const userRepo = createUserRepository(tx);

    let est = await estRepo.findByName(estName);
    if (!est) {
      est = await estRepo.create({
        publicId: `est_${crypto.randomUUID()}`,
        name: estName,
        category: 'CLINIC',
        timezone: 'Asia/Kolkata',
        now,
      });

      const deptRes = await tx.run(
        'INSERT INTO departments (establishment_id, name, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [est.id, 'General Medicine', 'Primary outpatient consultations', 1, now, now],
      );

      await tx.run(
        'INSERT INTO services (department_id, name, token_prefix, default_service_minutes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [deptRes.lastInsertRowid, 'General Consultation', 'OPD', 10, now, now],
      );

      await tx.run('INSERT INTO queue_settings (establishment_id, service_id, updated_at) VALUES (?, NULL, ?)', [
        est.id,
        now,
      ]);
    }

    let adminUser = await userRepo.findByEmailWithHash(adminEmail);
    if (!adminUser) {
      adminUser = await userRepo.create({
        publicId: `usr_${crypto.randomUUID()}`,
        establishmentId: est.id,
        fullName: 'Seed Admin',
        email: adminEmail,
        passwordHash: adminHash,
        role: 'ADMIN',
        now,
      });
    }

    let staffUser = await userRepo.findByEmailWithHash(staffEmail);
    if (!staffUser) {
      staffUser = await userRepo.create({
        publicId: `usr_${crypto.randomUUID()}`,
        establishmentId: est.id,
        fullName: 'Seed Staff',
        email: staffEmail,
        passwordHash: staffHash,
        role: 'STAFF',
        now,
      });
    }

    return {
      establishmentPublicId: est.public_id,
      adminEmail: adminUser.email,
      staffEmail: staffUser.email,
    };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  if (config.isProduction) {
    throw new Error('Refusing to run development db:seed in production.');
  }
  const db = await openDatabase({ url: config.databaseUrl, authToken: config.databaseAuthToken });
  try {
    await runMigrations(db);
    const result = await seedDatabase(db);
    console.log('Seed completed cleanly:', result);
  } finally {
    closeDatabase(db);
  }
}
