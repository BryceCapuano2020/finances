import type { ChangeRecord, Op, RowRef } from "@finances/core";
import { byKeys, keyedRows } from "../changes/capture.ts";
import { restoreStatements } from "../changes/restore.ts";
import { capturedKeys, snapshotSql } from "../changes/snapshot.ts";
import { tracked } from "../changes/tracked.ts";

const NAME = /^[a-z_]+$/;

const named = (names: string[]) => {
  for (const name of names) if (!NAME.test(name)) throw new Error(`bad column ${name}`);
  return names;
};

const where = (key: ChangeRecord) =>
  named(Object.keys(key))
    .map((c) => `${c} = ?`)
    .join(" AND ");

const keyOf = (ref: RowRef) => tracked(ref.table).keys.map((k) => ref.key[k] ?? null);

const groupKeys = (refs: RowRef[]) => {
  const groups = new Map<string, unknown[][]>();
  for (const ref of refs) {
    const table = tracked(ref.table).table;
    const keys = groups.get(table) ?? [];
    keys.push(keyOf(ref));
    groups.set(table, keys);
  }
  return groups;
};

const readTable = async (db: D1Database, table: string, keys: unknown[][]) => {
  const def = tracked(table);
  const columns = capturedKeys(def);
  const found = await db
    .prepare(
      `SELECT json_array(${columns.join(", ")}) AS key_json, ${snapshotSql(def, columns)} AS row_json
       FROM (${keyedRows(table)}) k`,
    )
    .bind(JSON.stringify(keys))
    .all<{ key_json: string; row_json: string | null }>();
  return found.results.map((r) => [`${table}${r.key_json}`, r.row_json] as const);
};

export const readRows = async (db: D1Database, refs: RowRef[]) => {
  const tables = await Promise.all(
    [...groupKeys(refs)].map(([table, keys]) => readTable(db, table, keys)),
  );
  const rows = new Map(tables.flat());
  return refs.map((ref) => {
    const json = rows.get(`${tracked(ref.table).table}${JSON.stringify(keyOf(ref))}`);
    return json ? (JSON.parse(json) as ChangeRecord) : null;
  });
};

const upsert = (db: D1Database, table: string, op: Extract<Op, { kind: "upsert" }>) => {
  const row = { ...op.key, ...op.values };
  const columns = named(Object.keys(row));
  const keys = named(Object.keys(op.key));
  const updates = columns.filter((c) => !keys.includes(c)).map((c) => `${c} = excluded.${c}`);
  return db
    .prepare(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})
       ON CONFLICT(${keys.join(", ")}) DO UPDATE SET ${updates.join(", ")}`,
    )
    .bind(...Object.values(row));
};

export const opStatements = (db: D1Database, op: Op): D1PreparedStatement[] => {
  const def = tracked(op.table);
  if (def.tagSet)
    return restoreStatements(db, [
      {
        table: def.table,
        key: keyOf(op) as string[],
        from: {},
        to: op.kind === "delete" ? null : op.values,
      },
    ]);
  if (op.kind === "delete")
    return [
      db.prepare(`DELETE FROM ${def.table} WHERE ${where(op.key)}`).bind(...Object.values(op.key)),
    ];
  return [upsert(db, def.table, op)];
};

export const opCaptures = (ops: Op[]) =>
  [...groupKeys(ops)].map(([table, keys]) => byKeys(table, keys));
