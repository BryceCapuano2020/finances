export const racing = (db: D1Database, edit: () => Promise<unknown>, times = 1) => {
  let left = times;
  return {
    prepare: (sql: string) => db.prepare(sql),
    batch: async (statements: D1PreparedStatement[]) => {
      if (left > 0) {
        left -= 1;
        await edit();
      }
      return db.batch(statements);
    },
  } as unknown as D1Database;
};
