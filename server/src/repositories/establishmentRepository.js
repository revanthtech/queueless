export function createEstablishmentRepository(db) {
  const findByIdStmt = db.prepare(
    'SELECT id, public_id, name, category, address, timezone, is_active, created_at, updated_at FROM establishments WHERE id = ?',
  );
  const findByPublicIdStmt = db.prepare(
    'SELECT id, public_id, name, category, address, timezone, is_active, created_at, updated_at FROM establishments WHERE public_id = ?',
  );
  const findByNameStmt = db.prepare(
    'SELECT id, public_id, name, category, address, timezone, is_active, created_at, updated_at FROM establishments WHERE name = ?',
  );
  const insertStmt = db.prepare(`
    INSERT INTO establishments (public_id, name, category, address, timezone, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  return {
    findById(id) {
      return findByIdStmt.get(id) || null;
    },
    findByPublicId(publicId) {
      return findByPublicIdStmt.get(publicId) || null;
    },
    findByName(name) {
      return findByNameStmt.get(name) || null;
    },
    create({ publicId, name, category, address = null, timezone = 'UTC', isActive = 1, now }) {
      const result = insertStmt.run(publicId, name, category, address, timezone, isActive ? 1 : 0, now, now);
      return findByIdStmt.get(Number(result.lastInsertRowid));
    },
  };
}
