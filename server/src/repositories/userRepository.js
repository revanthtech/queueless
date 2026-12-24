export function createUserRepository(db) {
  const findByEmailStmt = db.prepare(`
    SELECT u.id, u.public_id, u.establishment_id, u.full_name, u.email, u.password_hash,
           u.role, u.is_active, u.last_login_at, u.created_at, u.updated_at,
           e.name AS establishment_name, e.public_id AS establishment_public_id,
           e.is_active AS establishment_is_active
    FROM users u
    JOIN establishments e ON e.id = u.establishment_id
    WHERE u.email = ?
  `);

  const findByIdStmt = db.prepare(`
    SELECT u.id, u.public_id, u.establishment_id, u.full_name, u.email,
           u.role, u.is_active, u.last_login_at, u.created_at, u.updated_at,
           e.name AS establishment_name, e.public_id AS establishment_public_id,
           e.is_active AS establishment_is_active
    FROM users u
    JOIN establishments e ON e.id = u.establishment_id
    WHERE u.id = ?
  `);

  const insertStmt = db.prepare(`
    INSERT INTO users (public_id, establishment_id, full_name, email, password_hash, role, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const updateLastLoginStmt = db.prepare(`
    UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?
  `);

  return {
    findByEmailWithHash(email) {
      return findByEmailStmt.get(String(email).trim().toLowerCase()) || null;
    },
    findSafeById(id) {
      return findByIdStmt.get(id) || null;
    },
    create({ publicId, establishmentId, fullName, email, passwordHash, role, isActive = 1, now }) {
      const normalizedEmail = String(email).trim().toLowerCase();
      const result = insertStmt.run(
        publicId,
        establishmentId,
        fullName,
        normalizedEmail,
        passwordHash,
        role,
        isActive ? 1 : 0,
        now,
        now,
      );
      return findByIdStmt.get(Number(result.lastInsertRowid));
    },
    recordLogin(userId, now) {
      updateLastLoginStmt.run(now, now, userId);
    },
  };
}
