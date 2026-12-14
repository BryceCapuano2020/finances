import type { ChangeRecord, JsonValue, Op, RowRef } from "@finances/core";
import { byKeys, type Capture } from "../changes/capture.ts";
import { snapshotSql } from "../changes/snapshot.ts";
import { tracked } from "../changes/tracked.ts";

const NAME = /^[a-z_]+$/;

const named = (names: string[]) => {
  for (const name of names) if (!NAME.test(name)) throw new Error(`bad column ${name}`);
  return names;
};

export const at = (i: number, source = "value") => `json_extract(${source}, '$[${i}]')`;

const groupBy = <T>(items: T[], keyOf: (item: T) => string) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.values()];
};

export const opKey = (op: { table: string; key: ChangeRecord }) => {
  const def = tracked(op.table);
  const extra = Object.keys(op.key).filter((k) => !def.keys.includes(k));
  if (extra.length || def.keys.some((k) => !(k in op.key)))
    throw new Error(`op on ${def.table} must key by ${def.keys.join(", ")}`);
  return def.keys.map((k) => op.key[k] as JsonValue);
};

export const readRows = async (db: D1Database, refs: RowRef[]) => {
  const out: (ChangeRecord | null)[] = refs.map(() => null);
  const indexed = refs.map((ref, index) => ({ ref, index }));
  for (const members of groupBy(indexed, ({ ref }) => `${ref.table}|${Object.keys(ref.key)}`)) {
    const first = members[0] as (typeof members)[number];
    const def = tracked(first.ref.table);
    const columns = named(Object.keys(first.ref.key));
    const keys = JSON.stringify(members.map(({ ref }) => Object.values(ref.key)));
    const sql = def.tagSet
      ? `SELECT j.key AS i, ${snapshotSql(def, [at(0, "j.value")])} AS snap FROM json_each(?) j`
      : `SELECT j.key AS i, t.* FROM json_each(?) j JOIN ${def.table} t
         ON ${columns.map((c, i) => `t.${c} = ${at(i, "j.value")}`).join(" AND ")}`;
    const found = await db.prepare(sql).bind(keys).all<ChangeRecord & { i: number }>();
    for (const { i, snap, ...row } of found.results) {
      const slot = (members[i] as (typeof members)[number]).index;
      out[slot] ??= def.tagSet ? JSON.parse(String(snap)) : row;
    }
  }
  return out;
};

export const opCaptures = (ops: Op[]): Capture[] =>
  groupBy(ops, (op) => tracked(op.table).table).map((group) => {
    const keys = [...new Set(group.map((op) => JSON.stringify(opKey(op))))];
    return byKeys(
      tracked((group[0] as Op).table).table,
      keys.map((k) => JSON.parse(k)),
    );
  });

const valueColumns = (op: Op) =>
  op.kind === "delete" ? [] : named(Object.keys(op.values)).filter((c) => !(c in op.key));

const tagStatements = (db: D1Database, rows: string) => [
  db
    .prepare(
      `DELETE FROM transaction_tags WHERE transaction_id IN (SELECT ${at(0)} FROM json_each(?))`,
    )
    .bind(rows),
  db
    .prepare(
      `INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id)
       SELECT ${at(0, "j.value")}, t.value FROM json_each(?) j, json_each(${at(1, "j.value")}) t
       WHERE EXISTS (SELECT 1 FROM tags WHERE id = t.value)
         AND EXISTS (SELECT 1 FROM transactions WHERE id = ${at(0, "j.value")})`,
    )
    .bind(rows),
];

const groupStatements = (db: D1Database, group: Op[]) => {
  const op = group[0] as Op;
  const def = tracked(op.table);
  const keys = def.keys;
  const values = valueColumns(op);
  const rows = JSON.stringify(
    group.map((o) => [
      ...opKey(o),
      ...values.map((c) => (o.kind === "delete" ? null : (o.values[c] ?? null))),
    ]),
  );
  if (def.tagSet) return tagStatements(db, rows).slice(0, op.kind === "delete" ? 1 : 2);
  const t = def.table;
  if (op.kind === "delete")
    return [
      db
        .prepare(
          `DELETE FROM ${t} WHERE EXISTS (SELECT 1 FROM json_each(?) WHERE ${keys.map((k, i) => `${t}.${k} = ${at(i)}`).join(" AND ")})`,
        )
        .bind(rows),
    ];
  const source = [...keys, ...values].map((c, i) => `${at(i)} AS ${c}`).join(", ");
  if (op.kind === "update")
    return [
      db
        .prepare(
          `UPDATE ${t} SET ${values.map((c) => `${c} = j.${c}`).join(", ")}
           FROM (SELECT ${source} FROM json_each(?)) j
           WHERE ${keys.map((k) => `${t}.${k} = j.${k}`).join(" AND ")}`,
        )
        .bind(rows),
    ];
  const columns = [...keys, ...values];
  const set = values.length
    ? `UPDATE SET ${values.map((c) => `${c} = excluded.${c}`).join(", ")}`
    : "NOTHING";
  return [
    db
      .prepare(
        `INSERT INTO ${t} (${columns.join(", ")}) SELECT ${columns.join(", ")} FROM (SELECT ${source} FROM json_each(?)) WHERE true
         ON CONFLICT(${keys.join(", ")}) DO ${set}`,
      )
      .bind(rows),
  ];
};

const signature = (op: Op) => `${op.kind}|${tracked(op.table).table}|${valueColumns(op)}`;

export const opStatements = (db: D1Database, ops: Op[]) => {
  const runs: Op[][] = [];
  for (const op of ops) {
    const last = runs.at(-1);
    if (last && signature(last[0] as Op) === signature(op)) last.push(op);
    else runs.push([op]);
  }
  return runs.flatMap((run) => groupStatements(db, run));
};
