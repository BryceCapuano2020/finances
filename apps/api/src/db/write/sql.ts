import type { ChangeRecord, Op, RowRef } from "@finances/core";
import { byKey } from "../changes/capture.ts";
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

export const readRow = (db: D1Database, ref: RowRef) =>
  db
    .prepare(`SELECT * FROM ${tracked(ref.table).table} WHERE ${where(ref.key)}`)
    .bind(...Object.values(ref.key))
    .first<ChangeRecord>();

export const opStatement = (db: D1Database, op: Op) => {
  const table = tracked(op.table).table;
  if (op.kind === "delete")
    return db.prepare(`DELETE FROM ${table} WHERE ${where(op.key)}`).bind(...Object.values(op.key));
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

export const opCapture = (op: Op) => {
  const def = tracked(op.table);
  return byKey(def.table, ...def.keys.map((k) => op.key[k]));
};
