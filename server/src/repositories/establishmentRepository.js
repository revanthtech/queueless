export function createEstablishmentRepository(db) {
  const selectCols = 'id, public_id, name, category, address, timezone, is_active, created_at, updated_at';

  return {
    async findById(id) {
      return db.get(`SELECT ${selectCols} FROM establishments WHERE id = ?`, [id]);
    },
    async findByPublicId(publicId) {
      return db.get(`SELECT ${selectCols} FROM establishments WHERE public_id = ?`, [publicId]);
    },
    async findByName(name) {
      return db.get(`SELECT ${selectCols} FROM establishments WHERE name = ?`, [name]);
    },
    async create({ publicId, name, category, address = null, timezone = 'UTC', isActive = 1, now }) {
      const result = await db.run(
        `INSERT INTO establishments (public_id, name, category, address, timezone, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [publicId, name, category, address, timezone, isActive ? 1 : 0, now, now],
      );
      return db.get(`SELECT ${selectCols} FROM establishments WHERE id = ?`, [result.lastInsertRowid]);
    },
  };
}
