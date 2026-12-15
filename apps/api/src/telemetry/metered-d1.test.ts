import { emptyDbCost } from "@finances/core";
import { expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { meteredD1 } from "./metered-d1.ts";

const setup = () => {
  const cost = emptyDbCost();
  return { cost, db: meteredD1(testD1(), cost) };
};

const noteKinds = "SELECT name FROM sqlite_master WHERE type = 'table' LIMIT 2";

it("counts every query shape and passes results through", async () => {
  const { db, cost } = setup();
  const plain = testD1();
  const all = await db.prepare(noteKinds).bind().all();
  expect(all.results).toEqual((await plain.prepare(noteKinds).all()).results);
  await db.prepare(noteKinds).first();
  await db.prepare(noteKinds).raw();
  await db.prepare("SELECT 1").run();
  expect(cost.queries).toBe(4);
});

it("adds result meta from the database", async () => {
  const cost = emptyDbCost();
  const stub = {
    prepare: () => ({
      all: async () => ({ results: [], meta: { duration: 3, rows_read: 40, rows_written: 2 } }),
      bind() {
        return this;
      },
    }),
  } as unknown as D1Database;
  await meteredD1(stub, cost).prepare("x").bind(1).all();
  expect(cost).toEqual({ queries: 1, dbMs: 3, rowsRead: 40, rowsWritten: 2 });
});

it("counts each statement of a batch and runs them", async () => {
  const { db, cost } = setup();
  const out = await db.batch([db.prepare("SELECT 1"), db.prepare("SELECT 2")]);
  expect(out).toHaveLength(2);
  expect(cost.queries).toBe(2);
});

it("lets database errors through unchanged", async () => {
  const { db } = setup();
  await expect(db.prepare("SELECT * FROM no_such_table").all()).rejects.toThrow(/no_such_table/);
});

it("never changes results when the accumulator is broken", async () => {
  const frozen = Object.freeze(emptyDbCost());
  const db = meteredD1(testD1(), frozen);
  const rows = await db.prepare(noteKinds).all();
  expect(rows.results.length).toBeGreaterThan(0);
});
