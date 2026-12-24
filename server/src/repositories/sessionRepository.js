export function createSessionRepository(db) {
  const insertStmt = db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at, created_at, last_seen_at, user_agent)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const findActiveByHashStmt = db.prepare(`
    SELECT s.id AS session_id, s.expires_at, s.created_at AS session_created_at,
           u.id AS user_id, u.public_id, u.establishment_id, u.full_name, u.email,
           u.role, u.is_active, e.name AS establishment_name,
           e.public_id AS establishment_public_id, e.is_active AS establishment_is_active
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    JOIN establishments e ON e.id = u.establishment_id
    WHERE s.token_hash = ?
  `);

  const touchStmt = db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?');
  const deleteByHashStmt = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const deleteExpiredStmt = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
  const deleteByUserStmt = db.prepare('DELETE FROM sessions WHERE user_id = ?');

  return {
    create({ tokenHash, userId, expiresAt, now, userAgent = null }) {
      const safeAgent = userAgent ? String(userAgent).slice(0, 240) : null;
      insertStmt.run(tokenHash, userId, expiresAt, now, now, safeAgent);
    },
    findByTokenHash(tokenHash) {
      return findActiveByHashStmt.get(tokenHash) || null;
    },
    touch(sessionId, now) {
      touchStmt.run(now, sessionId);
    },
    deleteByTokenHash(tokenHash) {
      deleteByHashStmt.run(tokenHash);
    },
    deleteExpired(now) {
      const result = deleteExpiredStmt.run(now);
      return result.changes;
    },
    deleteAllForUser(userId) {
      const result = deleteByUserStmt.run(userId);
      return result.changes;
    },
  };
}
