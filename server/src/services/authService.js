import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { hashPassword, verifyPassword } from './passwordService.js';

export function hashSessionToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function toSafeUserDto(row) {
  return {
    public_id: row.public_id,
    full_name: row.full_name,
    email: row.email,
    role: row.role,
    establishment_id: row.establishment_id,
    establishment_public_id: row.establishment_public_id,
    establishment_name: row.establishment_name,
  };
}

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password.';

export function createAuthService({ config, userRepo, sessionRepo, nowFn = () => new Date() }) {
  // Pre-computed dummy hash keeps unknown-email verification timing closer to valid lookups
  const dummyHashPromise = hashPassword('dummy-timing-equalizer-value');

  return {
    async login({ email, password, userAgent }) {
      const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const rawPassword = typeof password === 'string' ? password : '';

      if (!normalizedEmail || !rawPassword) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Email and password are required.');
      }
      if (normalizedEmail.length > 160 || rawPassword.length > 128) {
        throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
      }

      const user = await userRepo.findByEmailWithHash(normalizedEmail);
      if (!user) {
        const dummyHash = await dummyHashPromise;
        await verifyPassword(rawPassword, dummyHash);
        throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
      }

      const passwordMatches = await verifyPassword(rawPassword, user.password_hash);
      if (!passwordMatches || user.is_active !== 1 || user.establishment_is_active !== 1) {
        throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
      }

      const now = nowFn();
      const nowIso = now.toISOString();
      const ttlSeconds = config.sessionTtlHours * 3600;
      const expiresAtIso = new Date(now.getTime() + ttlSeconds * 1000).toISOString();
      const rawToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = hashSessionToken(rawToken);

      await sessionRepo.deleteExpired(nowIso);
      await sessionRepo.create({
        tokenHash,
        userId: user.id,
        expiresAt: expiresAtIso,
        now: nowIso,
        userAgent,
      });
      await userRepo.recordLogin(user.id, nowIso);

      return {
        rawToken,
        maxAgeSeconds: ttlSeconds,
        expiresAt: expiresAtIso,
        user: toSafeUserDto(user),
      };
    },

    async resolveSession(rawToken) {
      if (!rawToken || typeof rawToken !== 'string') return null;
      const tokenHash = hashSessionToken(rawToken);
      const record = await sessionRepo.findByTokenHash(tokenHash);
      if (!record) return null;

      const nowIso = nowFn().toISOString();
      if (record.expires_at <= nowIso || record.is_active !== 1 || record.establishment_is_active !== 1) {
        await sessionRepo.deleteByTokenHash(tokenHash);
        return null;
      }

      await sessionRepo.touch(record.session_id, nowIso);
      return {
        sessionId: record.session_id,
        user: {
          id: record.user_id,
          ...toSafeUserDto(record),
        },
      };
    },

    async logout(rawToken) {
      if (!rawToken || typeof rawToken !== 'string') return;
      await sessionRepo.deleteByTokenHash(hashSessionToken(rawToken));
    },

    async pruneExpiredSessions() {
      return sessionRepo.deleteExpired(nowFn().toISOString());
    },
  };
}
