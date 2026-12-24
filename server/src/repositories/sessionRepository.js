export function createSessionRepository(db) {
  return {
    async create({ tokenHash, userId, expiresAt, now, userAgent = null }) {
      const safeAgent = userAgent ? String(userAgent).slice(0, 240) : null;
      await db.run(
        `INSERT INTO sessions (token_hash, user_id, expires_at, created_at, last_seen_at, user_agent)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [tokenHash, userId, expiresAt, now, now, safeAgent],
      );
    },
    async findByTokenHash(tokenHash) {
      return db.get(
        `SELECT s.id AS session_id, s.expires_at, s.created_at AS session_created_at,
                u.id AS user_id, u.public_id, u.establishment_id, u.full_name, u.email,
                u.role, u.is_active, e.name AS establishment_name,
                e.public_id AS establishment_public_id, e.is_active AS establishment_is_active
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         JOIN establishments e ON e.id = u.establishment_id
         WHERE s.token_hash = ?`,
        [tokenHash],
      );
    },
    async touch(sessionId, now) {
      await db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', [now, sessionId]);
    },
    async deleteByTokenHash(tokenHash) {
      await db.run('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
    },
    async deleteExpired(now) {
      const result = await db.run('DELETE FROM sessions WHERE expires_at <= ?', [now]);
      return result.changes;
    },
    async deleteAllForUser(userId) {
      const result = await db.run('DELETE FROM sessions WHERE user_id = ?', [userId]);
      return result.changes;
    },
  };
}
