import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(__dirname, '../..');

/**
 * Lightweight zero-dependency `.env` loader.
 * Populates process.env only for keys not already set in the environment.
 */
function loadDotEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function parsePositiveInt(raw, fallback, name) {
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid environment variable ${name}: expected a positive integer`);
  }
  return parsed;
}

function parseOrigins(raw) {
  return (raw || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

/**
 * Returns true when a database URL targets a remote libSQL / Turso deployment.
 */
export function isRemoteDatabaseUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return /^(libsql|https?|wss?):\/\//i.test(url.trim());
}

/**
 * Normalizes a local path or URL into a valid @libsql/client URL.
 * Converts Windows backslashes to forward slashes for `file:` URLs.
 */
export function normalizeDatabaseUrl(rawValue, { baseDir = SERVER_ROOT } = {}) {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed || trimmed === ':memory:') return ':memory:';
  if (isRemoteDatabaseUrl(trimmed)) return trimmed;

  if (trimmed.startsWith('file:')) {
    const filePart = trimmed.slice(5);
    if (filePart === ':memory:') return ':memory:';
    if (/^[a-zA-Z]:[\\/]/.test(filePart) || filePart.startsWith('/')) {
      return `file:${filePart.replace(/\\/g, '/')}`;
    }
    const resolved = path.resolve(baseDir, filePart);
    return `file:${resolved.replace(/\\/g, '/')}`;
  }

  const resolved = path.isAbsolute(trimmed) ? trimmed : path.resolve(baseDir, trimmed);
  return `file:${resolved.replace(/\\/g, '/')}`;
}

/**
 * Strips query parameters / potential embedded credentials before logging a DB URL.
 */
export function maskDatabaseUrl(url) {
  if (!url || url === ':memory:') return ':memory:';
  if (!isRemoteDatabaseUrl(url)) return url;
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } catch {
    return '[remote-libsql]';
  }
}

/**
 * Loads and validates server runtime configuration.
 * Supports local SQLite (`file:local.db`) and remote Turso (`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`).
 * Fails fast on invalid values or missing mandatory production settings.
 */
export function loadConfig(overrides = {}) {
  if (!overrides.skipDotEnv) {
    loadDotEnvFile(path.join(SERVER_ROOT, '.env'));
  }

  const env = { ...process.env, ...overrides };
  const nodeEnv = env.NODE_ENV || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error(`Invalid NODE_ENV: "${nodeEnv}". Expected development, test, or production.`);
  }

  const isProduction = nodeEnv === 'production';
  const port = parsePositiveInt(env.PORT, 4000, 'PORT');
  if (port > 65535) {
    throw new Error('Invalid environment variable PORT: must be <= 65535');
  }

  const allowedOrigins = parseOrigins(env.CLIENT_ORIGIN || (isProduction ? '' : 'http://localhost:5173'));
  if (isProduction && allowedOrigins.length === 0) {
    throw new Error('CLIENT_ORIGIN must be explicitly configured in production');
  }

  // Unified database URL resolution:
  // 1. TURSO_DATABASE_URL (recommended for Turso or explicit libSQL URL)
  // 2. DATABASE_URL (e.g. file:local.db)
  // 3. DATABASE_PATH (legacy compatibility, e.g. ./data/queueless.sqlite or :memory:)
  // 4. Default: :memory: in test, file:local.db in dev/prod fallback
  const rawDbTarget =
    env.TURSO_DATABASE_URL ||
    env.DATABASE_URL ||
    env.DATABASE_PATH ||
    (nodeEnv === 'test' ? ':memory:' : 'file:local.db');
  const databaseUrl = normalizeDatabaseUrl(rawDbTarget, { baseDir: SERVER_ROOT });
  const isRemoteDatabase = isRemoteDatabaseUrl(databaseUrl);
  const databaseAuthToken = env.TURSO_AUTH_TOKEN ? String(env.TURSO_AUTH_TOKEN).trim() : '';

  if (isProduction && isRemoteDatabase && !databaseAuthToken) {
    throw new Error('TURSO_AUTH_TOKEN must be configured when using a remote TURSO_DATABASE_URL in production');
  }

  // Preserve filesystem path helper for local-only backup/restore utilities
  const databasePath =
    !isRemoteDatabase && databaseUrl !== ':memory:'
      ? path.resolve(databaseUrl.slice(5))
      : databaseUrl;

  const trustProxyRaw = env.TRUST_PROXY;
  const trustProxy =
    trustProxyRaw === 'true' || trustProxyRaw === '1'
      ? 1
      : Number.isInteger(Number.parseInt(trustProxyRaw, 10)) && Number.parseInt(trustProxyRaw, 10) > 0
        ? Number.parseInt(trustProxyRaw, 10)
        : false;

  const sessionCookieName = (env.SESSION_COOKIE_NAME || 'ql_session').trim();
  if (!/^[a-zA-Z0-9_-]{3,40}$/.test(sessionCookieName)) {
    throw new Error('Invalid SESSION_COOKIE_NAME: use 3-40 alphanumeric, underscore, or hyphen characters');
  }

  const appPublicUrl = (env.APP_PUBLIC_URL || allowedOrigins[0] || 'http://localhost:5173').replace(/\/+$/, '');
  const isLocalPublicUrl = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(appPublicUrl);
  const allowInsecureHttp = env.ALLOW_INSECURE_HTTP === 'true' || env.ALLOW_INSECURE_HTTP === '1';
  if (isProduction && !appPublicUrl.startsWith('https://') && !isLocalPublicUrl && !allowInsecureHttp) {
    throw new Error(
      'APP_PUBLIC_URL must use https:// in production so mobile browsers allow camera QR scanning (set ALLOW_INSECURE_HTTP=true only for isolated local tests)',
    );
  }

  const serveClient =
    env.SERVE_CLIENT !== undefined && env.SERVE_CLIENT !== ''
      ? env.SERVE_CLIENT === 'true' || env.SERVE_CLIENT === '1'
      : isProduction;
  const rawClientDistDir = env.CLIENT_DIST_DIR || '../client/dist';
  const clientDistDir = path.isAbsolute(rawClientDistDir)
    ? rawClientDistDir
    : path.resolve(SERVER_ROOT, rawClientDistDir);

  return {
    nodeEnv,
    isProduction,
    port,
    databaseUrl,
    databaseAuthToken,
    databasePath,
    isRemoteDatabase,
    maskedDatabaseUrl: maskDatabaseUrl(databaseUrl),
    allowedOrigins,
    appPublicUrl,
    serveClient,
    clientDistDir,
    sessionCookieName,
    sessionTtlHours: parsePositiveInt(env.SESSION_TTL_HOURS, 12, 'SESSION_TTL_HOURS'),
    loginRateLimitWindowMs: parsePositiveInt(
      env.LOGIN_RATE_LIMIT_WINDOW_MS,
      15 * 60 * 1000,
      'LOGIN_RATE_LIMIT_WINDOW_MS',
    ),
    loginRateLimitMaxAttempts: parsePositiveInt(
      env.LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
      10,
      'LOGIN_RATE_LIMIT_MAX_ATTEMPTS',
    ),
    logLevel: env.LOG_LEVEL || (nodeEnv === 'test' ? 'silent' : 'info'),
    trustProxy,
  };
}
