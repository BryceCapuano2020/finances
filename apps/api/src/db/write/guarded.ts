export const ERASING =
  "SELECT 1 FROM plaid_locks WHERE name = 'erase' AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')";

const REFUSED = `${ERASING} OR (name = 'erase-done' AND expires_at > ?)`;

const GUARD = `INSERT INTO write_guards (ok) SELECT 0 WHERE EXISTS (${REFUSED})`;

const WRITES =
  /^\s*(insert|update|delete|replace)\b|^\s*with\b[\s\S]*\b(insert into|delete from|update \w+ set)\b/i;

const writesData = (sql: string) => WRITES.test(sql) && !/\bplaid_locks\b/.test(sql);

interface Held {
  statement: D1PreparedStatement;
  write: boolean;
}

const held = new WeakMap<object, Held>();
const unguardedBy = new WeakMap<object, D1Database>();

export const keepUnguarded = (guarded: D1Database, open: D1Database) => {
  unguardedBy.set(guarded, open);
};

export const unguarded = (db: D1Database) => unguardedBy.get(db) ?? db;

interface Guard {
  statement: () => D1PreparedStatement;
  writes: (sql: string) => boolean;
  refusal: (error: unknown) => Promise<unknown>;
}

const guardedBy = (db: D1Database, guard: Guard): D1Database => {
  const together = async <T>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> => {
    try {
      const [, ...results] = await db.batch<T>([guard.statement(), ...statements]);
      return results;
    } catch (e) {
      throw await guard.refusal(e);
    }
  };
  const alone = async <T>(statement: D1PreparedStatement) =>
    (await together<T>([statement]))[0] as D1Result<T>;
  const wrap = (statement: D1PreparedStatement, write: boolean): D1PreparedStatement => {
    const first = async (column?: string) => {
      const row = (await alone<Record<string, unknown>>(statement)).results[0];
      return (column === undefined ? row : row?.[column]) ?? null;
    };
    const wrapped = {
      bind: (...values: unknown[]) => wrap(statement.bind(...values), write),
      all: () => (write ? alone(statement) : statement.all()),
      run: () => (write ? alone(statement) : statement.run()),
      first: (column?: string) => {
        if (write) return first(column);
        return column === undefined ? statement.first() : statement.first(column);
      },
      raw: () => statement.raw(),
    } as unknown as D1PreparedStatement;
    held.set(wrapped, { statement, write });
    return wrapped;
  };
  return {
    prepare: (sql: string) => wrap(db.prepare(sql), guard.writes(sql)),
    batch: (statements: D1PreparedStatement[]) => {
      const inner = statements.map((s) => held.get(s)?.statement ?? s);
      return statements.some((s) => held.get(s)?.write) ? together(inner) : db.batch(inner);
    },
    exec: (sql: string) => db.exec(sql),
    withSession: (...args: Parameters<D1Database["withSession"]>) => db.withSession(...args),
    dump: () => db.dump(),
  } as D1Database;
};

export const guardedD1 = (db: D1Database, startedAt = new Date()): D1Database => {
  const since = startedAt.toISOString();
  return guardedBy(db, {
    statement: () => db.prepare(GUARD).bind(since),
    writes: writesData,
    refusal: async (e) =>
      (await db.prepare(REFUSED).bind(since).first()) ? new Error("A delete is running") : e,
  });
};

const HOLDS = "SELECT 1 FROM plaid_locks WHERE name = ? AND expires_at > ?";

export class Superseded extends Error {}

export const heldD1 = (db: D1Database, name: string, now: () => Date) => {
  const holds = () => db.prepare(HOLDS).bind(name, now().toISOString());
  const still = async () => {
    if (!(await holds().first())) throw new Superseded();
  };
  const held = guardedBy(db, {
    statement: () =>
      db
        .prepare(`INSERT INTO write_guards (ok) SELECT 0 WHERE NOT EXISTS (${HOLDS})`)
        .bind(name, now().toISOString()),
    writes: (sql) => WRITES.test(sql),
    refusal: async (e) => ((await holds().first()) ? e : new Superseded()),
  });
  return { db: held, still };
};
