import { parseRecord, type StoredRow } from "./read.ts";

interface Link {
  table: string;
  now: string;
  named: (record: Record<string, unknown>) => unknown[];
}

const parsed = (value: unknown): unknown => {
  try {
    return JSON.parse(String(value ?? "null"));
  } catch {
    return null;
  }
};

const listed = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const column = (table: string, name: string): Link => ({
  table,
  now: `SELECT ${name} FROM ${table}`,
  named: (record) => [record[name]],
});

const field = (table: string, json: string, name: string): Link => ({
  table,
  now: `SELECT json_extract(${json}, '$.${name}') FROM ${table}`,
  named: (record) => [(parsed(record[json]) as Record<string, unknown> | null)?.[name]],
});

const list = (table: string, json: string, name?: string): Link => ({
  table,
  now: `SELECT j.value FROM ${table}, json_each(${table}.${json}${name ? `, '$.${name}'` : ""}) j`,
  named: (record) => {
    const value = parsed(record[json]);
    return listed(name ? (value as Record<string, unknown> | null)?.[name] : value);
  },
});

const each = (table: string, json: string, name: string): Link => ({
  table,
  now: `SELECT json_extract(j.value, '$.${name}') FROM ${table}, json_each(${table}.${json}) j`,
  named: (record) =>
    listed(parsed(record[json])).map((item) => (item as Record<string, unknown>)[name]),
});

const LINKS: Record<string, Link[]> = {
  categories: [
    column("transactions", "category_id"),
    column("transaction_overrides", "category_id"),
    each("transaction_splits", "lines_json", "categoryId"),
    column("budget_lines", "category_id"),
    field("rules", "actions_json", "setCategoryId"),
    field("rules", "actions_json", "paybackCategoryId"),
    list("saved_filters", "query_json", "categoryIds"),
    list("saved_filters", "query_json", "exceptCategoryIds"),
    list("budget_settings", "off_category_ids_json"),
    each("budget_settings", "sinking_funds_json", "categoryId"),
    column("recurring_streams", "category_id"),
    column("schedule_entries", "category_id"),
    column("category_merges", "into_id"),
  ],
  tags: [
    {
      table: "transaction_tags",
      now: "SELECT tag_id FROM transaction_tags",
      named: (record) => listed(record.tag_ids),
    },
    list("rules", "actions_json", "addTags"),
    list("saved_filters", "query_json", "tagIds"),
    list("saved_filters", "query_json", "exceptTagIds"),
  ],
  accounts: [
    column("transactions", "account_id"),
    column("account_balances", "account_id"),
    column("holdings", "account_id"),
    column("statement_imports", "account_id"),
    column("investment_flows", "account_id"),
    list("rules", "criteria_json", "accountIds"),
    list("saved_filters", "query_json", "accountIds"),
    list("saved_filters", "query_json", "exceptAccountIds"),
    list("goals", "account_ids_json"),
    column("recurring_streams", "account_id"),
    column("schedule_entries", "account_id"),
    column("merged_imports", "account_id"),
    column("removed_bank_rows", "account_id"),
    column("plaid_account_links", "monarch_account_id"),
  ],
  transactions: [
    column("transaction_overrides", "transaction_id"),
    column("transaction_splits", "transaction_id"),
    column("transaction_flags", "transaction_id"),
    column("merged_imports", "kept_id"),
  ],
};

const namedBy = (links: Link[], tbl: string, json: string | null) => {
  const record = parseRecord(json);
  return record ? links.filter((l) => l.table === tbl).flatMap((l) => l.named(record)) : [];
};

const atRisk = (target: string, links: Link[], rows: StoredRow[]) => {
  const ids = new Set<unknown>();
  for (const r of rows) {
    if (r.tbl === target && r.before_json === null)
      ids.add((JSON.parse(r.key_json) as unknown[])[0]);
    const had = new Set(namedBy(links, r.tbl, r.after_json));
    for (const id of namedBy(links, r.tbl, r.before_json)) if (!had.has(id)) ids.add(id);
  }
  return [...ids].filter((id) => typeof id === "string" && id !== "");
};

const CASCADES = [
  ["transaction_tags", "tag_id", "transaction_id", "tags"],
  ["transaction_tags", "transaction_id", "transaction_id", "transactions"],
  ["transfer_pairs", "out_id", "id", "transactions"],
  ["transfer_pairs", "in_id", "id", "transactions"],
  ["payback_links", "charge_id", "id", "transactions"],
  ["payback_links", "payback_id", "id", "transactions"],
] as const;

const keysIn = (rows: StoredRow[], table: string, removedOnly = false) =>
  rows
    .filter((r) => r.tbl === table && !(removedOnly && r.before_json !== null))
    .map((r) => (JSON.parse(r.key_json) as unknown[])[0]);

const cascadeGuards = (db: D1Database, rows: StoredRow[]) =>
  CASCADES.flatMap(([table, column, key, target]) => {
    const removed = keysIn(rows, target, true);
    if (!removed.length) return [];
    return db
      .prepare(
        `INSERT INTO write_guards (ok) SELECT 0 FROM ${table}
         WHERE ${column} IN (SELECT value FROM json_each(?))
           AND ${key} NOT IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(removed), JSON.stringify(keysIn(rows, table)));
  });

const D1_COMPOUND_TERMS = 5;

const namedNow = (links: Link[]) =>
  Array.from({ length: Math.ceil(links.length / D1_COMPOUND_TERMS) }, (_, i) =>
    links.slice(i * D1_COMPOUND_TERMS, (i + 1) * D1_COMPOUND_TERMS).map((l) => l.now),
  )
    .map((group) => `w.value IN (${group.join(" UNION ALL ")})`)
    .join(" OR ");

const danglingGuards = (db: D1Database, rows: StoredRow[]) =>
  Object.entries(LINKS).flatMap(([target, links]) => {
    const ids = atRisk(target, links, rows);
    if (!ids.length) return [];
    return db
      .prepare(
        `INSERT INTO write_guards (ok) SELECT 0 FROM json_each(?) w
         WHERE NOT EXISTS (SELECT 1 FROM ${target} WHERE id = w.value)
           AND (${namedNow(links)})`,
      )
      .bind(JSON.stringify(ids));
  });

export const linkGuards = (db: D1Database, rows: StoredRow[]) => ({
  before: cascadeGuards(db, rows),
  after: danglingGuards(db, rows),
});
