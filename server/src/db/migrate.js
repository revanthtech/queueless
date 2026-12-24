import { pathToFileURL } from 'node:url';
import { loadConfig } from '../config/env.js';
import { openDatabase, runInTransaction, closeDatabase } from './client.js';

const MIGRATION_001_ID = '001_initial_schema';

const MIGRATION_001_SQL = `
CREATE TABLE IF NOT EXISTS establishments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('HOSPITAL', 'CLINIC', 'SALON', 'DIAGNOSTIC', 'SERVICE_CENTRE', 'OTHER')),
  address TEXT,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  establishment_id INTEGER NOT NULL REFERENCES establishments(id),
  name TEXT NOT NULL,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (establishment_id, name)
);

CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  department_id INTEGER NOT NULL REFERENCES departments(id),
  name TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  description TEXT,
  default_service_minutes INTEGER NOT NULL CHECK (default_service_minutes > 0),
  current_delay_minutes INTEGER NOT NULL DEFAULT 0 CHECK (current_delay_minutes >= 0),
  delay_reason TEXT,
  is_accepting_tokens INTEGER NOT NULL DEFAULT 1 CHECK (is_accepting_tokens IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_services_department_active ON services (department_id, is_active);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id TEXT NOT NULL UNIQUE,
  establishment_id INTEGER NOT NULL REFERENCES establishments(id),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('STAFF', 'ADMIN')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  last_login_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_establishment_role ON users (establishment_id, role, is_active);

CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS service_counters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES services(id),
  assigned_user_id INTEGER REFERENCES users(id),
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'CLOSED' CHECK (status IN ('ACTIVE', 'PAUSED', 'CLOSED')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_service_counters_service_status ON service_counters (service_id, status);

CREATE TABLE IF NOT EXISTS qr_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  establishment_id INTEGER NOT NULL REFERENCES establishments(id),
  department_id INTEGER REFERENCES departments(id),
  service_id INTEGER REFERENCES services(id),
  qr_token TEXT NOT NULL UNIQUE,
  qr_type TEXT NOT NULL CHECK (qr_type IN ('REGISTRATION', 'ARRIVAL_VERIFICATION')),
  label TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  expires_at TEXT,
  created_by_user_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_qr_codes_scope ON qr_codes (establishment_id, qr_type, is_active);

CREATE TABLE IF NOT EXISTS queue_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  establishment_id INTEGER NOT NULL REFERENCES establishments(id),
  service_id INTEGER REFERENCES services(id),
  min_window_spread_minutes INTEGER NOT NULL DEFAULT 10 CHECK (min_window_spread_minutes >= 5),
  max_window_spread_minutes INTEGER NOT NULL DEFAULT 30 CHECK (max_window_spread_minutes >= min_window_spread_minutes),
  rolling_sample_size INTEGER NOT NULL DEFAULT 20 CHECK (rolling_sample_size > 0),
  default_travel_buffer_minutes INTEGER NOT NULL DEFAULT 10 CHECK (default_travel_buffer_minutes >= 0),
  max_travel_buffer_minutes INTEGER NOT NULL DEFAULT 60 CHECK (max_travel_buffer_minutes >= default_travel_buffer_minutes),
  delay_alert_threshold_minutes INTEGER NOT NULL DEFAULT 10 CHECK (delay_alert_threshold_minutes > 0),
  return_alert_lead_minutes INTEGER NOT NULL DEFAULT 10 CHECK (return_alert_lead_minutes >= 0),
  grace_period_minutes INTEGER NOT NULL DEFAULT 10 CHECK (grace_period_minutes > 0),
  missed_turn_policy TEXT NOT NULL DEFAULT 'REQUEUE_OFFSET' CHECK (missed_turn_policy IN ('REQUEUE_OFFSET', 'MOVE_TO_END', 'MARK_MISSED')),
  requeue_offset_positions INTEGER NOT NULL DEFAULT 3 CHECK (requeue_offset_positions > 0),
  max_missed_turns INTEGER NOT NULL DEFAULT 2 CHECK (max_missed_turns > 0),
  prefer_verified_on_call INTEGER NOT NULL DEFAULT 1 CHECK (prefer_verified_on_call IN (0, 1)),
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_queue_settings_scope ON queue_settings (establishment_id, COALESCE(service_id, 0));

CREATE TABLE IF NOT EXISTS daily_token_sequences (
  service_id INTEGER NOT NULL REFERENCES services(id),
  service_date TEXT NOT NULL,
  last_number INTEGER NOT NULL DEFAULT 0 CHECK (last_number >= 0),
  PRIMARY KEY (service_id, service_date)
);

CREATE TABLE IF NOT EXISTS queue_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id TEXT NOT NULL UNIQUE,
  tracking_token TEXT NOT NULL UNIQUE,
  idempotency_key TEXT UNIQUE,
  establishment_id INTEGER NOT NULL REFERENCES establishments(id),
  service_id INTEGER NOT NULL REFERENCES services(id),
  assigned_counter_id INTEGER REFERENCES service_counters(id),
  registration_qr_id INTEGER REFERENCES qr_codes(id),
  arrival_qr_id INTEGER REFERENCES qr_codes(id),
  service_date TEXT NOT NULL,
  sequence_number INTEGER NOT NULL CHECK (sequence_number > 0),
  token_code TEXT NOT NULL,
  customer_name TEXT,
  source TEXT NOT NULL CHECK (source IN ('QR_SELF', 'STAFF_ASSISTED')),
  status TEXT NOT NULL CHECK (status IN (
    'WAITING', 'NOTIFIED', 'ARRIVED_VERIFIED', 'CALLED', 'IN_SERVICE',
    'COMPLETED', 'DELAYED', 'ABSENT', 'REQUEUED', 'MISSED', 'CANCELLED', 'EXPIRED'
  )),
  priority_level TEXT NOT NULL DEFAULT 'NORMAL' CHECK (priority_level IN ('NORMAL', 'PRIORITY', 'EMERGENCY')),
  queue_order_key REAL NOT NULL,
  travel_time_buffer_minutes INTEGER NOT NULL DEFAULT 0 CHECK (travel_time_buffer_minutes >= 0),
  missed_turn_count INTEGER NOT NULL DEFAULT 0 CHECK (missed_turn_count >= 0),
  estimated_return_window_start TEXT,
  estimated_return_window_end TEXT,
  initial_window_start TEXT,
  initial_window_end TEXT,
  recommended_return_prompt_at TEXT,
  last_prediction_updated_at TEXT,
  arrival_verified_at TEXT,
  called_at TEXT,
  service_started_at TEXT,
  completed_at TEXT,
  cancelled_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (service_id, service_date, sequence_number)
);
CREATE INDEX IF NOT EXISTS idx_queue_tokens_queue_order
  ON queue_tokens (service_id, service_date, status, priority_level, queue_order_key);
CREATE INDEX IF NOT EXISTS idx_queue_tokens_establishment_date
  ON queue_tokens (establishment_id, service_date, status);

CREATE TABLE IF NOT EXISTS token_status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL REFERENCES queue_tokens(id),
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('CUSTOMER', 'STAFF', 'ADMIN', 'SYSTEM')),
  actor_user_id INTEGER REFERENCES users(id),
  reason TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_token_status_history_token ON token_status_history (token_id, created_at);

CREATE TABLE IF NOT EXISTS priority_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL REFERENCES queue_tokens(id),
  previous_priority TEXT NOT NULL CHECK (previous_priority IN ('NORMAL', 'PRIORITY', 'EMERGENCY')),
  new_priority TEXT NOT NULL CHECK (new_priority IN ('NORMAL', 'PRIORITY', 'EMERGENCY')),
  reason_category TEXT NOT NULL,
  reason_note TEXT,
  changed_by_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_priority_audit_token ON priority_audit_logs (token_id, created_at);
CREATE INDEX IF NOT EXISTS idx_priority_audit_user ON priority_audit_logs (changed_by_user_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL REFERENCES queue_tokens(id),
  notification_type TEXT NOT NULL CHECK (notification_type IN (
    'TOKEN_ISSUED', 'RETURN_WINDOW_APPROACHING', 'DELAY_ALERT', 'ARRIVAL_VERIFIED',
    'TURN_CALLED', 'MARKED_ABSENT', 'REQUEUED', 'MISSED_TURN', 'CANCELLED'
  )),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'IN_APP',
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_token ON notifications (token_id, created_at);

CREATE TABLE IF NOT EXISTS service_duration_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES services(id),
  token_id INTEGER NOT NULL UNIQUE REFERENCES queue_tokens(id),
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  is_outlier INTEGER NOT NULL DEFAULT 0 CHECK (is_outlier IN (0, 1)),
  recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_duration_samples_service ON service_duration_samples (service_id, is_outlier, recorded_at);
`;

const MIGRATIONS = [{ id: MIGRATION_001_ID, sql: MIGRATION_001_SQL }];

/**
 * Splits a multi-statement SQL DDL string into individual statements safely.
 */
function splitStatements(sql) {
  return sql
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Applies pending migrations idempotently inside atomic libSQL write transactions.
 * Works identically against local `file:local.db` and remote Turso.
 */
export async function runMigrations(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);

  const applied = [];

  for (const migration of MIGRATIONS) {
    const existing = await db.get('SELECT 1 AS found FROM schema_migrations WHERE id = ?', [migration.id]);
    if (existing) continue;

    await runInTransaction(db, async (tx) => {
      for (const stmt of splitStatements(migration.sql)) {
        await tx.execute(stmt);
      }
      await tx.run('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)', [
        migration.id,
        new Date().toISOString(),
      ]);
    });
    applied.push(migration.id);
  }

  return applied;
}

// Allow direct execution via `npm run db:migrate`
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  const db = await openDatabase({ url: config.databaseUrl, authToken: config.databaseAuthToken });
  try {
    const applied = await runMigrations(db);
    console.log(
      applied.length > 0
        ? `Applied migrations on ${config.maskedDatabaseUrl}: ${applied.join(', ')}`
        : `Database schema on ${config.maskedDatabaseUrl} is already up to date.`,
    );
  } finally {
    closeDatabase(db);
  }
}
