export interface RowStats {
  rowsRead: number;
  rowsWritten: number;
}

interface PlanStep {
  detail: string;
}

const SCAN = /^SCAN (\w+)/;
const SEARCH = /^SEARCH /;

const tableSize = async (db: D1Database, table: string) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>("n")) ?? 0;

const knownTables = async (db: D1Database) =>
  new Set(
    (
      await db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all<{ name: string }>()
    ).results.map((r) => r.name),
  );

const planOf = async (db: D1Database, sql: string, params: unknown[]) =>
  (
    await db
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .bind(...params)
      .all<PlanStep>()
  ).results.map((step) => step.detail);

const scannedRows = async (db: D1Database, sql: string, params: unknown[]) => {
  const [plan, tables] = await Promise.all([planOf(db, sql, params), knownTables(db)]);
  const scanned = plan.flatMap((d) => SCAN.exec(d)?.[1] ?? []).filter((t) => tables.has(t));
  const sizes = await Promise.all(scanned.map((t) => tableSize(db, t)));
  return {
    fullScanRows: sizes.reduce((a, b) => a + b, 0),
    searches: plan.some((d) => SEARCH.test(d)),
  };
};

const returnedRows = (out: unknown) => (Array.isArray(out) ? out.length : out ? 1 : 0);

interface Scan {
  fullScanRows: number;
  searches: boolean;
}

interface Recipe {
  sql: string;
  params: unknown[];
}

const recipes = new WeakMap<object, Recipe>();

const readCost = (scan: Scan, returned: number) =>
  scan.fullScanRows + (scan.searches || scan.fullScanRows === 0 ? returned : 0);

const changesOf = (out: unknown) =>
  (out as { meta?: { changes?: number } } | null)?.meta?.changes ?? 0;

export const rowStatsD1 = (db: D1Database, stats: RowStats): D1Database => {
  const track = async (recipe: Recipe, run: () => Promise<unknown>) => {
    const scan = await scannedRows(db, recipe.sql, recipe.params);
    const out = await run();
    const results = (out as { results?: unknown[] } | null)?.results;
    stats.rowsRead += readCost(scan, returnedRows(results ?? out) + changesOf(out));
    stats.rowsWritten += changesOf(out);
    return out;
  };
  const statement = (recipe: Recipe): D1PreparedStatement => {
    const raw = db.prepare(recipe.sql).bind(...recipe.params);
    const wrapped = {
      bind: (...values: unknown[]) => statement({ sql: recipe.sql, params: values }),
      all: () => track(recipe, () => raw.all()),
      first: (column?: string) =>
        track(recipe, () => (column === undefined ? raw.first() : raw.first(column))),
      run: () => track(recipe, () => raw.run()),
      raw: () => track(recipe, () => raw.raw()),
    } as unknown as D1PreparedStatement;
    recipes.set(wrapped, recipe);
    return wrapped;
  };
  return {
    prepare: (sql: string) => statement({ sql, params: [] }),
    batch: async (statements: D1PreparedStatement[]) => {
      const list = statements.map((s) => recipes.get(s) as Recipe);
      const scans = await Promise.all(list.map((r) => scannedRows(db, r.sql, r.params)));
      const out = await db.batch(list.map((r) => db.prepare(r.sql).bind(...r.params)));
      out.forEach((result, i) => {
        stats.rowsRead += readCost(
          scans[i] as Scan,
          changesOf(result) + (result.results?.length ?? 0),
        );
        stats.rowsWritten += changesOf(result);
      });
      return out;
    },
    exec: (sql: string) => db.exec(sql),
  } as unknown as D1Database;
};
