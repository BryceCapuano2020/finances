import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const migrations = join(import.meta.dirname, "..", "migrations");

class Statement {
  constructor(
    private db: DatabaseSync,
    private sql: string,
    private params: SQLInputValue[] = [],
  ) {}
  bind(...params: unknown[]) {
    return new Statement(this.db, this.sql, params as SQLInputValue[]);
  }
  async all<T>() {
    return { results: this.db.prepare(this.sql).all(...this.params) as T[], success: true };
  }
  async first<T>(column?: string) {
    const row = this.db.prepare(this.sql).get(...this.params) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    return (column ? row[column] : row) as T;
  }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.params);
    return {
      success: true,
      meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) },
    };
  }
  inBatch() {
    return /^\s*SELECT/i.test(this.sql) ? this.all() : this.run();
  }
  async raw<T>() {
    return this.db
      .prepare(this.sql)
      .all(...this.params)
      .map((r) => Object.values(r)) as T[];
  }
}

export const testD1 = (): D1Database => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(migrations).sort())
    db.exec(readFileSync(join(migrations, file), "utf8"));
  let queue: Promise<unknown> = Promise.resolve();
  const runBatch = async (statements: Statement[]) => {
    db.exec("BEGIN");
    try {
      const out = [];
      for (const s of statements) out.push(await s.inBatch());
      db.exec("COMMIT");
      return out;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  return {
    prepare: (sql: string) => new Statement(db, sql),
    batch: (statements: Statement[]) => {
      const turn = queue.then(() => runBatch(statements));
      queue = turn.catch(() => undefined);
      return turn;
    },
    exec: async (sql: string) => {
      db.exec(sql);
      return { count: 0, duration: 0 };
    },
  } as unknown as D1Database;
};
