export function createQrRepository(db) {
  return {
    async findByToken(qrToken) {
      return db.get(
        `SELECT q.id, q.establishment_id, q.department_id, q.service_id,
                q.qr_token, q.qr_type, q.label, q.is_active, q.expires_at,
                q.created_by_user_id, q.created_at,
                e.public_id AS establishment_public_id,
                e.name AS establishment_name,
                e.category AS establishment_category,
                e.timezone AS establishment_timezone,
                e.is_active AS establishment_is_active
         FROM qr_codes q
         JOIN establishments e ON e.id = q.establishment_id
         WHERE q.qr_token = ?`,
        [qrToken],
      );
    },
    async findScopedById(id, establishmentId) {
      return db.get(
        `SELECT q.id, q.establishment_id, q.department_id, q.service_id,
                q.qr_token, q.qr_type, q.label, q.is_active, q.expires_at,
                q.created_by_user_id, q.created_at
         FROM qr_codes q
         WHERE q.id = ? AND q.establishment_id = ?`,
        [id, establishmentId],
      );
    },
    async listByEstablishment(establishmentId) {
      return db.all(
        `SELECT q.id, q.establishment_id, q.department_id, q.service_id,
                q.qr_token, q.qr_type, q.label, q.is_active, q.expires_at,
                q.created_by_user_id, q.created_at
         FROM qr_codes q
         WHERE q.establishment_id = ?
         ORDER BY q.created_at DESC, q.id DESC`,
        [establishmentId],
      );
    },
    async create({
      establishmentId,
      departmentId = null,
      serviceId = null,
      qrToken,
      qrType,
      label,
      expiresAt = null,
      createdByUserId = null,
      now,
    }) {
      const result = await db.run(
        `INSERT INTO qr_codes (
           establishment_id, department_id, service_id, qr_token,
           qr_type, label, is_active, expires_at, created_by_user_id, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [establishmentId, departmentId, serviceId, qrToken, qrType, label, expiresAt, createdByUserId, now],
      );
      return db.get(
        `SELECT q.id, q.establishment_id, q.department_id, q.service_id,
                q.qr_token, q.qr_type, q.label, q.is_active, q.expires_at,
                q.created_by_user_id, q.created_at
         FROM qr_codes q
         WHERE q.id = ? AND q.establishment_id = ?`,
        [result.lastInsertRowid, establishmentId],
      );
    },
    async revoke(id, establishmentId) {
      const result = await db.run('UPDATE qr_codes SET is_active = 0 WHERE id = ? AND establishment_id = ?', [
        id,
        establishmentId,
      ]);
      return result.changes > 0;
    },
  };
}
