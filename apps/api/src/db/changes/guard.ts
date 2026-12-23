import { chunked } from "../write/chunks.ts";
import { at } from "../write/sql.ts";
import { parseRecord, type StoredRow } from "./read.ts";
import { snapshotSql } from "./snapshot.ts";
import { tracked } from "./tracked.ts";

export interface SeenRow extends StoredRow {
  seen: string | null;
}

const UNDONE =
  "FROM change_batches WHERE undone_by IS NOT NULL AND id IN (SELECT value FROM json_each(?))";

const rowGuard = (db: D1Database, table: string, rows: SeenRow[]) => {
  const def = tracked(table);
  const keys = def.keys.map((_, i) => at(i + 1));
  return db
    .prepare(
      `INSERT INTO write_guards (ok) SELECT 0 FROM json_each(?) WHERE NOT (${snapshotSql(def, keys)} IS ${at(0)})`,
    )
    .bind(JSON.stringify(rows.map((r) => [r.seen, ...(JSON.parse(r.key_json) as unknown[])])));
};

type Watch = [table: string, columns: string[], by: string];

const TAGS: Watch = ["transaction_tags", ["transaction_id", "tag_id"], "transaction_id"];

const linked = (table: string, by: string): Watch => [table, tracked(table).columns, by];

const referencing = (): Record<string, Watch[]> => ({
  transactions: [
    TAGS,
    linked("transfer_pairs", "out_id"),
    linked("transfer_pairs", "in_id"),
    linked("payback_links", "charge_id"),
    linked("payback_links", "payback_id"),
  ],
  tags: [["transaction_tags", TAGS[1], "tag_id"]],
  categories: [linked("transaction_overrides", "category_id")],
  accounts: ["account_balances", "holdings", "statement_imports", "investment_flows"].map((t) =>
    linked(t, "account_id"),
  ),
});

const OF_TRANSACTION = [
  "transaction_overrides",
  "transaction_splits",
  "transaction_flags",
  "transaction_tags",
];

const watched = (rows: SeenRow[]) => {
  const found = new Map<Watch, Set<unknown>>();
  const add = (watch: Watch, ...ids: unknown[]) => {
    const known = found.get(watch) ?? new Set();
    for (const id of ids) known.add(id);
    found.set(watch, known);
  };
  const removed = referencing();
  const transaction: Watch = ["transactions", ["id"], "id"];
  const tag: Watch = ["tags", ["id"], "id"];
  for (const r of rows) {
    const [id] = JSON.parse(r.key_json) as unknown[];
    if (r.before_json === null) for (const watch of removed[r.tbl] ?? []) add(watch, id);
    if (OF_TRANSACTION.includes(r.tbl)) add(transaction, id);
    if (r.tbl === "transaction_tags")
      add(tag, ...((parseRecord(r.before_json)?.tag_ids ?? []) as string[]));
  }
  return [...found].map(([watch, ids]) => ({ watch, ids: JSON.stringify([...ids]) }));
};

const unchanged = async (db: D1Database, { watch, ids }: ReturnType<typeof watched>[number]) => {
  const [table, columns, by] = watch;
  const now = `(SELECT json_group_array(json_array(${columns.join(", ")})) FROM
    (SELECT * FROM ${table} WHERE ${by} IN (SELECT value FROM json_each(?1)) ORDER BY rowid))`;
  const seen = await db.prepare(`SELECT ${now} AS seen`).bind(ids).first<{ seen: string }>();
  return db
    .prepare(`INSERT INTO write_guards (ok) SELECT 0 WHERE NOT (${now} IS ?2)`)
    .bind(ids, seen?.seen ?? null);
};

export const undoGuards = async (db: D1Database, batchIds: string[], rows: SeenRow[]) => [
  db.prepare(`INSERT INTO write_guards (ok) SELECT 0 ${UNDONE}`).bind(JSON.stringify(batchIds)),
  ...[...new Set(rows.map((r) => r.tbl))].flatMap((table) =>
    chunked(
      rows.filter((r) => r.tbl === table),
      100,
    ).map((chunk) => rowGuard(db, table, chunk)),
  ),
  ...(await Promise.all(watched(rows).map((w) => unchanged(db, w)))),
];

const REFUSED = /constraint failed|SQLITE_CONSTRAINT/;

export const stopped = <Row>(why: "raced" | "depends", rows: Row[]) =>
  why === "raced"
    ? { kind: "stale" as const, rows, raced: true as const }
    : { kind: "stale" as const, rows, depends: true as const };

const holds = async (db: D1Database, guards: D1PreparedStatement[]) => {
  try {
    await db.batch(guards);
    return true;
  } catch (e) {
    if (e instanceof Error && REFUSED.test(e.message)) return false;
    throw e;
  }
};

export const guardedUndo = async (
  db: D1Database,
  batchIds: string[],
  guards: D1PreparedStatement[],
  write: () => Promise<unknown>,
): Promise<"written" | "undone" | "raced" | "depends"> => {
  try {
    await write();
    return "written";
  } catch (e) {
    if (!(e instanceof Error && REFUSED.test(e.message))) throw e;
    const undone = await db
      .prepare(`SELECT COUNT(*) AS n ${UNDONE}`)
      .bind(JSON.stringify(batchIds))
      .first<{ n: number }>();
    if (undone?.n === batchIds.length) return "undone";
    return (await holds(db, guards)) ? "depends" : "raced";
  }
};
