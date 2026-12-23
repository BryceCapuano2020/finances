import type { UserTable } from "./registry.ts";

const PAGE = 1000;

const selectSql = ({ name, columns, redact }: UserTable) => {
  const list = columns.map((c) => (redact[c] ? `${redact[c]} AS "${c}"` : `"${c}"`)).join(", ");
  return `SELECT rowid AS page_at, ${list} FROM "${name}" WHERE rowid > ? ORDER BY rowid LIMIT ${PAGE}`;
};

export async function* tablePages(db: D1Database, table: UserTable) {
  const sql = selectSql(table);
  let after = Number.MIN_SAFE_INTEGER;
  for (;;) {
    const { results } = await db
      .prepare(sql)
      .bind(after)
      .all<Record<string, unknown> & { page_at: number }>();
    if (results.length) yield results.map(({ page_at: _, ...row }) => row);
    if (results.length < PAGE) return;
    after = results.at(-1)?.page_at ?? after;
  }
}
