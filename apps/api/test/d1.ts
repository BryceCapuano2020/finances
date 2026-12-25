import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";

const migrations = join(import.meta.dirname, "..", "migrations");

// A trial makes hundreds of databases and runs the same few statements thousands of times,
// so the schema is migrated once and each statement is compiled once per database.
const migrated = (() => {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(migrations).sort())
    db.exec(readFileSync(join(migrations, file), "utf8"));
  return db.serialize();
})();

const d1Limits = {
  compoundSelect: 5,
  variableNumber: 100,
  likePatternLength: 50,
  sqlLength: 100_000,
  column: 100,
  exprDepth: 100,
  functionArg: 100,
};

type Prepare = (sql: string) => StatementSync;

class Statement {
  constructor(
    private compile: Prepare,
    private sql: string,
    private params: SQLInputValue[] = [],
  ) {}
  bind(...params: unknown[]) {
    return new Statement(this.compile, this.sql, params as SQLInputValue[]);
  }
  async all<T>() {
    return { results: this.compile(this.sql).all(...this.params) as T[], success: true };
  }
  async first<T>(column?: string) {
    const row = this.compile(this.sql).get(...this.params) as Record<string, unknown> | undefined;
    if (!row) return null;
    return (column ? row[column] : row) as T;
  }
  async run() {
    const r = this.compile(this.sql).run(...this.params);
    return {
      success: true,
      meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) },
    };
  }
  inBatch() {
    if (/^\s*SELECT/i.test(this.sql)) return this.all();
    return /\bRETURNING\b/i.test(this.sql) ? this.returning() : this.run();
  }
  async returning() {
    const { results } = await this.all();
    return { results, success: true, meta: { changes: results.length } };
  }
  async raw<T>() {
    return this.compile(this.sql)
      .all(...this.params)
      .map((r) => Object.values(r)) as T[];
  }
}

export const testD1 = (): D1Database => {
  const db = new DatabaseSync(":memory:", { limits: d1Limits });
  db.deserialize(migrated);
  db.exec("PRAGMA foreign_keys = ON");
  const compiled = new Map<string, StatementSync>();
  const compile: Prepare = (sql) => {
    const known = compiled.get(sql);
    if (known) return known;
    const statement = db.prepare(sql);
    compiled.set(sql, statement);
    return statement;
  };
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
    prepare: (sql: string) => new Statement(compile, sql),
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
