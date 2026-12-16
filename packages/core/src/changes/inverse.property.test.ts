import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { holds } from "../testkit/snapshot.ts";
import { inverseRows } from "./inverse.ts";
import { type ChangeBatch, type ChangeRow, type JsonValue, WHOLE_RECORD } from "./types.ts";

type Store = Record<string, Record<string, JsonValue>>;

const apply = (store: Store, rows: ChangeRow[]): Store => {
  const next: Store = structuredClone(store);
  for (const row of rows) {
    const key = `${row.entity}:${row.entityId}`;
    if (row.field !== WHOLE_RECORD) next[key] = { ...next[key], [row.field]: row.after };
    else if (row.after === null) delete next[key];
    else next[key] = row.after as Record<string, JsonValue>;
  }
  return next;
};

const valueArb: fc.Arbitrary<JsonValue> = fc.oneof(
  fc.constant(null),
  fc.boolean(),
  fc.integer({ min: -100_000, max: 100_000 }),
  fc.constantFrom("food", "fun", "Shop"),
);

const editArb = fc.record({
  id: fc.constantFrom("t1", "t2", "t3"),
  field: fc.constantFrom("category_id", "amount_cents", "notes", WHOLE_RECORD),
  value: valueArb,
});

const caseArb = fc.record({
  store: fc.dictionary(
    fc.constantFrom("transaction:t1", "transaction:t2"),
    fc.dictionary(fc.constantFrom("category_id", "amount_cents", "notes"), valueArb),
  ),
  edits: fc.array(editArb, { maxLength: 8 }),
});

const batchOf = (
  store: Store,
  edits: (typeof editArb extends fc.Arbitrary<infer E> ? E : never)[],
) => {
  let current = store;
  const rows: ChangeRow[] = [];
  for (const { id, field, value } of edits) {
    const record = current[`transaction:${id}`];
    const after: JsonValue =
      field === WHOLE_RECORD ? (value === null ? null : { notes: value }) : value;
    const before: JsonValue = field === WHOLE_RECORD ? (record ?? null) : (record?.[field] ?? null);
    const row: ChangeRow = { entity: "transaction", entityId: id, field, before, after };
    rows.push(row);
    current = apply(current, [row]);
  }
  const batch: ChangeBatch = { id: "b", at: "2025-01-01T00:00:00Z", actor: { kind: "user" }, rows };
  return { batch, after: current };
};

const normal = (store: Store): Store =>
  Object.fromEntries(
    Object.entries(store)
      .map(([k, v]) => [k, Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null))])
      .filter(([, v]) => Object.keys(v as object).length > 0),
  );

describe("undo and redo", () => {
  it("undo returns the store to where the batch started", () => {
    holds(
      caseArb,
      ({ store, edits }) => {
        const { batch, after } = batchOf(store, edits);
        expect(normal(apply(after, inverseRows(batch)))).toEqual(normal(store));
      },
      500,
    );
  });

  it("redo after undo is the identity", () => {
    holds(
      caseArb,
      ({ store, edits }) => {
        const { batch, after } = batchOf(store, edits);
        const undo = inverseRows(batch);
        const redo = inverseRows({ ...batch, rows: undo });
        expect(redo).toEqual(batch.rows);
        expect(normal(apply(apply(after, undo), redo))).toEqual(normal(after));
      },
      500,
    );
  });
});
