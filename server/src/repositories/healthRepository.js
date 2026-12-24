export function createHealthRepository(db) {
  const pingStmt = db.prepare('SELECT 1 AS ok');
  return {
    ping() {
      const row = pingStmt.get();
      if (!row || row.ok !== 1) {
        throw new Error('SQLite connectivity probe failed');
      }
      return true;
    },
  };
}
