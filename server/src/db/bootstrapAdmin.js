import crypto from 'node:crypto';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { loadConfig } from '../config/env.js';
import { openDatabase, runInTransaction, closeDatabase } from './client.js';
import { runMigrations } from './migrate.js';
import { createEstablishmentRepository } from '../repositories/establishmentRepository.js';
import { createUserRepository } from '../repositories/userRepository.js';
import { hashPassword } from '../services/passwordService.js';

const VALID_CATEGORIES = new Set(['HOSPITAL', 'CLINIC', 'SALON', 'DIAGNOSTIC', 'SERVICE_CENTRE', 'OTHER']);

function assertValidEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 120) {
    throw new Error('Please provide a valid admin email address.');
  }
  return normalized;
}

function assertStrongPassword(password) {
  const value = String(password || '');
  if (value.length < 10 || value.length > 128) {
    throw new Error('Admin password must be between 10 and 128 characters long.');
  }
  if (/CHANGE_ME|PASSWORD123|QWERTY|ADMIN123/i.test(value)) {
    throw new Error('Refusing placeholder or weak default password. Choose a strong unique password.');
  }
  return value;
}

function assertValidTimezone(timezone) {
  const tz = String(timezone || 'UTC').trim();
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    throw new Error(`Invalid IANA timezone identifier: "${tz}".`);
  }
  return tz;
}

function promptLine(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptHidden(question) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      return resolve('');
    }
    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    function onData(char) {
      if (char === '\r' || char === '\n' || char === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(value);
      } else if (char === '\u0003') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        process.exit(130);
      } else if (char === '\u007f' || char === '\b') {
        value = value.slice(0, -1);
      } else {
        value += char;
      }
    }
    stdin.on('data', onData);
  });
}

/**
 * One-time, atomic, idempotent-guarded production bootstrap.
 * Refuses to execute if any ADMIN account already exists.
 * Never exposes an HTTP endpoint and never logs or hardcodes passwords.
 */
export async function bootstrapProductionAdmin(db, options = {}) {
  const establishmentName = String(options.establishmentName || '').trim();
  if (!establishmentName || establishmentName.length > 120) {
    throw new Error('Establishment name is required (1–120 characters).');
  }

  const category = String(options.category || 'CLINIC').trim().toUpperCase();
  if (!VALID_CATEGORIES.has(category)) {
    throw new Error(`Invalid category "${category}". Use one of: ${Array.from(VALID_CATEGORIES).join(', ')}.`);
  }

  const timezone = assertValidTimezone(options.timezone || 'UTC');
  const adminName = String(options.adminName || 'System Administrator').trim().slice(0, 80);
  if (!adminName) {
    throw new Error('Admin full name is required.');
  }
  const adminEmail = assertValidEmail(options.adminEmail);
  const adminPassword = assertStrongPassword(options.adminPassword);

  const departmentName = String(options.departmentName || 'General').trim().slice(0, 80);
  const serviceName = String(options.serviceName || 'General Consultation').trim().slice(0, 100);
  const tokenPrefix = String(options.tokenPrefix || 'GEN')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  if (!tokenPrefix) {
    throw new Error('Token prefix must contain at least one letter or digit.');
  }
  const counterLabel = String(options.counterLabel || 'Counter 1').trim().slice(0, 50);
  const defaultMinutes = Number.parseInt(String(options.defaultServiceMinutes ?? 10), 10);
  if (!Number.isInteger(defaultMinutes) || defaultMinutes <= 0 || defaultMinutes > 240) {
    throw new Error('defaultServiceMinutes must be between 1 and 240.');
  }

  const passwordHash = await hashPassword(adminPassword);
  const now = new Date().toISOString();

  return runInTransaction(db, async (tx) => {
    const existingAdminRow = await tx.get("SELECT COUNT(*) AS count FROM users WHERE role = 'ADMIN'");
    if (Number(existingAdminRow?.count || 0) > 0) {
      throw new Error(
        'Bootstrap refused: an ADMIN account already exists in this database. Manage additional users from /admin/settings.',
      );
    }

    const estRepo = createEstablishmentRepository(tx);
    const userRepo = createUserRepository(tx);

    const est = await estRepo.create({
      publicId: `est_${crypto.randomUUID()}`,
      name: establishmentName,
      category,
      timezone,
      now,
    });

    await tx.run(
      'INSERT INTO queue_settings (establishment_id, service_id, updated_at) VALUES (?, NULL, ?)',
      [est.id, now],
    );

    const deptRes = await tx.run(
      'INSERT INTO departments (establishment_id, name, description, sort_order, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, 1, ?, ?)',
      [est.id, departmentName, 'Default initial department', now, now],
    );

    const svcRes = await tx.run(
      'INSERT INTO services (department_id, name, token_prefix, default_service_minutes, is_accepting_tokens, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1, ?, ?)',
      [deptRes.lastInsertRowid, serviceName, tokenPrefix, defaultMinutes, now, now],
    );

    const cntRes = await tx.run(
      "INSERT INTO service_counters (service_id, assigned_user_id, label, status, is_active, updated_at) VALUES (?, NULL, ?, 'CLOSED', 1, ?)",
      [svcRes.lastInsertRowid, counterLabel, now],
    );

    const adminUser = await userRepo.create({
      publicId: `usr_${crypto.randomUUID()}`,
      establishmentId: est.id,
      fullName: adminName,
      email: adminEmail,
      passwordHash,
      role: 'ADMIN',
      isActive: 1,
      now,
    });

    // Optional hook used only by automated tests to verify atomic rollback
    if (typeof options._afterInsertHook === 'function') {
      await options._afterInsertHook();
    }

    // Verify all records exist inside transaction before committing
    const verifiedAdminCount = Number((await tx.get("SELECT COUNT(*) AS count FROM users WHERE role = 'ADMIN'")).count);
    const verifiedEstCount = Number((await tx.get('SELECT COUNT(*) AS count FROM establishments')).count);

    return {
      establishment: {
        id: est.id,
        public_id: est.public_id,
        name: est.name,
        category: est.category,
        timezone: est.timezone,
      },
      department: { id: deptRes.lastInsertRowid, name: departmentName },
      service: { id: svcRes.lastInsertRowid, name: serviceName, token_prefix: tokenPrefix },
      counter: { id: cntRes.lastInsertRowid, label: counterLabel, status: 'CLOSED' },
      admin: {
        public_id: adminUser.public_id,
        full_name: adminUser.full_name,
        email: adminUser.email,
        role: adminUser.role,
      },
      verification: {
        adminCount: verifiedAdminCount,
        establishmentCount: verifiedEstCount,
      },
    };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  const db = await openDatabase({ url: config.databaseUrl, authToken: config.databaseAuthToken });
  try {
    await runMigrations(db);

    const existing = await db.get("SELECT COUNT(*) AS count FROM users WHERE role = 'ADMIN'");
    if (Number(existing?.count || 0) > 0) {
      throw new Error(
        `Bootstrap refused on ${config.maskedDatabaseUrl}: an ADMIN account already exists. Manage users from /admin/settings.`,
      );
    }

    const canPrompt = Boolean(process.stdin.isTTY);
    const establishmentName =
      process.env.BOOTSTRAP_ESTABLISHMENT_NAME ||
      (canPrompt ? await promptLine('Establishment name: ') : '');
    const category =
      process.env.BOOTSTRAP_ESTABLISHMENT_CATEGORY ||
      (canPrompt ? (await promptLine('Category [CLINIC/HOSPITAL/SALON/DIAGNOSTIC/SERVICE_CENTRE/OTHER] (CLINIC): ')) || 'CLINIC' : 'CLINIC');
    const timezone =
      process.env.BOOTSTRAP_TIMEZONE ||
      (canPrompt ? (await promptLine('IANA Timezone (Asia/Kolkata): ')) || 'Asia/Kolkata' : 'UTC');
    const adminName =
      process.env.BOOTSTRAP_ADMIN_NAME ||
      (canPrompt ? await promptLine('Admin full name: ') : '');
    const adminEmail =
      process.env.BOOTSTRAP_ADMIN_EMAIL ||
      (canPrompt ? await promptLine('Admin email: ') : '');
    const adminPassword =
      process.env.BOOTSTRAP_ADMIN_PASSWORD ||
      (canPrompt ? await promptHidden('Admin password (min 10 chars, hidden): ') : '');

    if (!adminPassword) {
      throw new Error(
        'Missing BOOTSTRAP_ADMIN_PASSWORD (set env vars or run in an interactive terminal to enter it securely).',
      );
    }

    const result = await bootstrapProductionAdmin(db, {
      establishmentName,
      category,
      timezone,
      adminName,
      adminEmail,
      adminPassword,
      departmentName: process.env.BOOTSTRAP_DEPARTMENT_NAME || 'General',
      serviceName: process.env.BOOTSTRAP_SERVICE_NAME || 'General Consultation',
      tokenPrefix: process.env.BOOTSTRAP_TOKEN_PREFIX || 'GEN',
      counterLabel: process.env.BOOTSTRAP_COUNTER_LABEL || 'Counter 1',
      defaultServiceMinutes: process.env.BOOTSTRAP_DEFAULT_MINUTES || 10,
    });

    console.log(
      JSON.stringify(
        {
          status: 'ok',
          database: config.maskedDatabaseUrl,
          ...result,
          nextSteps: [
            'Sign in at /login with the admin email and password you provided.',
            'Create Step 1 (Registration) and Step 2 (Arrival Verification) QR codes at /admin/qr-codes.',
            'Open a counter at /staff and remove any temporary BOOTSTRAP_* environment variables.',
          ],
        },
        null,
        2,
      ),
    );
  } catch (err) {
    console.error(`[QueueLess Bootstrap Error] ${err?.message || err}`);
    process.exit(1);
  } finally {
    closeDatabase(db);
  }
}
