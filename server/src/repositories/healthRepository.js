export function createHealthRepository(db) {
  return {
    async ping() {
      const row = await db.get('SELECT 1 AS ok');
      if (!row || Number(row.ok) !== 1) {
        throw new Error('Database connectivity probe failed');
      }
      return true;
    },
  };
}
