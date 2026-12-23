import { type UserTable, userTables } from "./registry.ts";

const PAGE = 1000;

type Row = Record<string, unknown> & { page_at: number };

const pageQuery = (db: D1Database, { name, columns, redact }: UserTable, after: number) => {
  const list = columns.map((c) => (redact[c] ? `${redact[c]} AS "${c}"` : `"${c}"`)).join(", ");
  return db
    .prepare(
      `SELECT rowid AS page_at, ${list} FROM "${name}" WHERE rowid > ? ORDER BY rowid LIMIT ${PAGE}`,
    )
    .bind(after);
};

async function* pagesFrom(db: D1Database, table: UserTable, first: Row[]) {
  let results = first;
  for (;;) {
    if (results.length) yield results.map(({ page_at: _, ...row }) => row);
    const last = results[PAGE - 1];
    if (!last) return;
    results = (await pageQuery(db, table, last.page_at).all<Row>()).results;
  }
}

export const exportPages = async (db: D1Database) => {
  const tables = userTables();
  const firsts = await db.batch<Row>(tables.map((t) => pageQuery(db, t, Number.MIN_SAFE_INTEGER)));
  return tables.map((table, i) => ({
    name: table.name,
    pages: pagesFrom(db, table, firsts[i]?.results ?? []),
  }));
};

export const rowsAfter = async (db: D1Database, table: string, after: number) => {
  const found = userTables().find((t) => t.name === table);
  return found ? (await pageQuery(db, found, after).all<Row>()).results : [];
};
