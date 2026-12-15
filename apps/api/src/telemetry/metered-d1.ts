import { addDbCost, type DbCost } from "@finances/core";

interface QueryMeta {
  duration?: number;
  rows_read?: number;
  rows_written?: number;
}

interface Measured {
  meta?: QueryMeta;
}

const costOf = (meta: QueryMeta | undefined, elapsedMs: number): DbCost => ({
  queries: 1,
  dbMs: meta?.duration ?? elapsedMs,
  rowsRead: meta?.rows_read ?? 0,
  rowsWritten: meta?.rows_written ?? 0,
});

const record = (total: DbCost, add: DbCost) => {
  try {
    Object.assign(total, addDbCost(total, add));
  } catch {
    return;
  }
};

const measured = async <T>(total: DbCost, run: () => Promise<T>, meta: (out: T) => QueryMeta[]) => {
  const started = performance.now();
  const out = await run();
  const elapsed = performance.now() - started;
  try {
    const metas = meta(out);
    for (const m of metas) record(total, costOf(m, elapsed / metas.length));
  } catch {
    return out;
  }
  return out;
};

const singleMeta = (out: unknown): QueryMeta[] => [(out as Measured | null)?.meta ?? {}];

const batchMeta = (out: unknown): QueryMeta[] =>
  (out as Measured[]).map((result) => result?.meta ?? {});

const inner = new WeakMap<object, D1PreparedStatement>();

const unwrap = (statement: D1PreparedStatement) => inner.get(statement) ?? statement;

const meteredStatement = (statement: D1PreparedStatement, total: DbCost): D1PreparedStatement => {
  const wrapped = {
    bind: (...values: unknown[]) => meteredStatement(statement.bind(...values), total),
    all: () => measured(total, () => statement.all(), singleMeta),
    run: () => measured(total, () => statement.run(), singleMeta),
    first: (column?: string) =>
      measured(
        total,
        () => (column === undefined ? statement.first() : statement.first(column)),
        () => [{}],
      ),
    raw: (options?: { columnNames?: boolean }) =>
      measured(
        total,
        () => (options ? statement.raw(options as { columnNames: true }) : statement.raw()),
        () => [{}],
      ),
  } as unknown as D1PreparedStatement;
  inner.set(wrapped, statement);
  return wrapped;
};

export const meteredD1 = (db: D1Database, total: DbCost): D1Database =>
  ({
    prepare: (sql: string) => meteredStatement(db.prepare(sql), total),
    batch: (statements: D1PreparedStatement[]) =>
      measured(total, () => db.batch(statements.map(unwrap)), batchMeta),
    exec: async (sql: string) => {
      const out = await db.exec(sql);
      record(total, {
        queries: out.count,
        dbMs: out.duration,
        rowsRead: 0,
        rowsWritten: 0,
      });
      return out;
    },
    withSession: (...args: Parameters<D1Database["withSession"]>) => db.withSession(...args),
    dump: () => db.dump(),
  }) as D1Database;
