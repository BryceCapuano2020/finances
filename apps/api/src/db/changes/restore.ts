import { type ChangeRecord, changedFields } from "@finances/core";
import { rank, type Tracked, tracked } from "./tracked.ts";

type Value = string | number | null;

export interface Restore {
  table: string;
  key: Value[];
  from: ChangeRecord | null;
  to: ChangeRecord | null;
}

const phase = ({ from, to }: Restore) => (!to ? 2 : !from ? 0 : 1);

const order = (a: Restore, b: Restore) => {
  const p = phase(a) - phase(b);
  if (p !== 0) return p;
  const r = rank(a.table) - rank(b.table);
  return phase(a) === 2 ? -r : r;
};

const tagSet = (db: D1Database, [id]: Value[], to: ChangeRecord | null) => [
  db.prepare("DELETE FROM transaction_tags WHERE transaction_id = ?").bind(id),
  db
    .prepare(
      `INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id)
       SELECT ?1, id FROM tags WHERE id IN (SELECT value FROM json_each(?2))
         AND EXISTS (SELECT 1 FROM transactions WHERE id = ?1)`,
    )
    .bind(id, JSON.stringify(to?.tag_ids ?? [])),
];

const statements = (db: D1Database, def: Tracked, { key, from, to }: Restore) => {
  if (def.tagSet) return tagSet(db, key, to);
  const where = def.keys.map((k) => `${k} = ?`).join(" AND ");
  if (!to) return [db.prepare(`DELETE FROM ${def.table} WHERE ${where}`).bind(...key)];
  if (!from) {
    const columns = Object.keys(to);
    const fill = Object.entries(def.fill ?? {});
    const names = [...columns, ...fill.map(([c]) => c)].join(", ");
    const values = [...columns.map(() => "?"), ...fill.map(([, sql]) => sql)].join(", ");
    return [
      db
        .prepare(
          `INSERT ${def.replaces ? "OR REPLACE " : ""}INTO ${def.table} (${names}) VALUES (${values})`,
        )
        .bind(...columns.map((c) => to[c] ?? null)),
    ];
  }
  const fields = changedFields(from, to);
  if (!fields.length) return [];
  return [
    db
      .prepare(`UPDATE ${def.table} SET ${fields.map((f) => `${f} = ?`).join(", ")} WHERE ${where}`)
      .bind(...fields.map((f) => to[f] ?? null), ...key),
  ];
};

export const restoreStatements = (db: D1Database, restores: Restore[]) =>
  [...restores].sort(order).flatMap((r) => statements(db, tracked(r.table), r));
