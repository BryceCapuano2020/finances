import {
  type BudgetLine,
  type ChangeRecord,
  type ChangeRow,
  fieldRows,
  type Held,
  isShortTransaction,
  type JsonValue,
  type Op,
  sameValue,
  shortTransaction,
  WHOLE_RECORD,
} from "@finances/core";
import { labelSql, snapshotSql } from "../changes/snapshot.ts";
import { type Tracked, tracked } from "../changes/tracked.ts";
import { at, opKey } from "./sql.ts";

export interface Touched {
  def: Tracked;
  key: JsonValue[];
  entityId: string;
  before: ChangeRecord | null;
  after: ChangeRecord | null;
  label: string | null;
  rows: ChangeRow[];
}

const same = sameValue;

const pick = (def: Tracked, record: ChangeRecord): ChangeRecord =>
  Object.fromEntries(def.columns.map((c) => [c, record[c] ?? null]));

const applied = (def: Tracked, state: ChangeRecord | null, op: Op): ChangeRecord | null => {
  if (def.tagSet) {
    const ids = op.kind === "delete" ? [] : (op.values.tag_ids as string[]);
    return { tag_ids: [...new Set(ids)].sort() };
  }
  if (op.kind === "delete") return null;
  if (op.kind === "update") return state && pick(def, { ...state, ...op.values });
  return pick(def, { ...(state ?? {}), ...op.values, ...op.key });
};

const snapshots = async (db: D1Database, def: Tracked, keys: JsonValue[][]) => {
  const keyed = def.keys.map((_, i) => at(i));
  const found = await db
    .prepare(
      `SELECT ${snapshotSql(def, keyed)} AS snap, ${labelSql(def, keyed)[0]} AS label
       FROM json_each(?) ORDER BY key`,
    )
    .bind(JSON.stringify(keys))
    .all<{ snap: string | null; label: string | null }>();
  return found.results.map((r) => ({
    record: r.snap === null ? null : (JSON.parse(r.snap) as ChangeRecord),
    label: r.label,
  }));
};

const nameOf = (record: ChangeRecord | null) =>
  typeof record?.name === "string" ? record.name : null;

const lineRecord = (l: BudgetLine): ChangeRecord => ({
  month: l.month,
  category_id: l.categoryId,
  planned_cents: l.plannedCents,
  rollover_cents: l.rolloverCents,
  source: null,
});

export const previewOps = async (
  db: D1Database,
  ops: Op[],
  down: BudgetLine[] = [],
): Promise<Touched[]> => {
  const written = new Map(
    down.map((l) => [JSON.stringify([l.month, l.categoryId]), lineRecord(l)]),
  );
  const touched = new Map<string, Touched>();
  for (const op of ops) {
    const def = tracked(op.table);
    const key = opKey(op);
    const id = `${def.table}${JSON.stringify(key)}`;
    if (!touched.has(id))
      touched.set(id, {
        def,
        key,
        entityId: `${def.prefix ?? ""}${key.join("|")}`,
        before: null,
        after: null,
        label: null,
        rows: [],
      });
  }
  const all = [...touched.values()];
  for (const table of new Set(all.map((t) => t.def.table))) {
    const group = all.filter((t) => t.def.table === table);
    const found = await snapshots(
      db,
      tracked(table),
      group.map((t) => t.key),
    );
    group.forEach((t, i) => {
      const unstored = table === "budget_lines" ? written.get(JSON.stringify(t.key)) : undefined;
      t.before = found[i]?.record ?? unstored ?? null;
      t.after = t.before;
      t.label = found[i]?.label ?? null;
    });
  }
  for (const op of ops) {
    const t = touched.get(`${tracked(op.table).table}${JSON.stringify(opKey(op))}`) as Touched;
    t.after = applied(t.def, t.after, op);
  }
  const order = [...new Set(ops.map((op) => tracked(op.table).table))];
  return order
    .flatMap((table) => all.filter((t) => t.def.table === table))
    .filter((t) => !same(t.before, t.after))
    .map((t) => {
      const label = t.label ?? nameOf(t.after) ?? nameOf(t.before);
      return {
        ...t,
        rows: fieldRows(t.def.entity, t.entityId, t.before, t.after, t.def.partial).map((r) =>
          label ? { ...r, label } : r,
        ),
      };
    });
};

export type Expected = Record<string, Record<string, JsonValue>>;

export interface Guard {
  def: Tracked;
  key: JsonValue[];
  field: string;
  value: JsonValue;
}

export type Checked =
  | { ok: true; guards: Guard[] }
  | { ok: false; stale: boolean; message: string };

const currentValue = (t: Touched, field: string) =>
  field === WHOLE_RECORD ? t.before : (t.before?.[field] ?? null);

export const checkExpected = (touched: Touched[], expected: Expected): Checked => {
  const guards: Guard[] = [];
  for (const [entityId, fields] of Object.entries(expected)) {
    for (const [field, value] of Object.entries(fields ?? {})) {
      const t = touched.find(
        (x) => x.entityId === entityId && (field === WHOLE_RECORD || x.def.columns.includes(field)),
      );
      if (!t)
        return {
          ok: false,
          stale: false,
          message: `${entityId} ${field} is not part of this write`,
        };
      const current = currentValue(t, field);
      const brief =
        field === WHOLE_RECORD && t.def.table === "transactions" && isShortTransaction(value);
      if (!same(brief && current ? shortTransaction(current as ChangeRecord) : current, value))
        return {
          ok: false,
          stale: true,
          message: `${entityId} ${field} changed since the preview`,
        };
      const record = field === WHOLE_RECORD && value !== null ? (value as ChangeRecord) : null;
      if (record)
        for (const column of brief ? Object.keys(record) : t.def.columns)
          guards.push({ def: t.def, key: t.key, field: column, value: record[column] ?? null });
      else guards.push({ def: t.def, key: t.key, field, value });
    }
  }
  return { ok: true, guards };
};

const PRESENT = "present";

export const heldGuards = (holds: Held[]): Guard[] =>
  holds.flatMap(({ table, key, values }) => {
    const row = { def: tracked(table), key: opKey({ table, key }) };
    if (values === null) return [{ ...row, field: WHOLE_RECORD, value: null }];
    const fields = Object.entries(values).map(([field, value]) => ({ ...row, field, value }));
    return fields.length ? fields : [{ ...row, field: PRESENT, value: null }];
  });

export const guardStatements = (db: D1Database, guards: Guard[]) =>
  guards.map(({ def, key, field, value }) => {
    const snap = snapshotSql(
      def,
      def.keys.map((_, i) => at(i, "?1")),
    );
    const guard = (holds: string) =>
      db.prepare(`INSERT INTO write_guards (ok) SELECT 0 WHERE NOT (${holds})`);
    if (field === PRESENT) return guard(`${snap} IS NOT NULL`).bind(JSON.stringify(key));
    return field === WHOLE_RECORD
      ? guard(`${snap} IS NULL`).bind(JSON.stringify(key))
      : guard(`json_extract(${snap}, '$.${field}') IS json_extract(?2, '$')`).bind(
          JSON.stringify(key),
          JSON.stringify(value),
        );
  });

export const ROW_CHANGED = "a row changed while this write ran";
export const DEPENDS = "This cannot be undone on its own";

export const isGuardFailure = (e: unknown) =>
  e instanceof Error && /write_guard_failed/.test(e.message);
