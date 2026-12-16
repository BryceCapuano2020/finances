import { describe, expect, it } from "vitest";
import { makeCategory } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

// Goals were scrapped on 2026-12-15. Their rows stay frozen in D1: nothing here
// selects from, writes to or deletes from `goals`.

const GOAL = { id: "g1", name: "Trip", target_cents: 100_000 };

const seeded = async () => {
  const db = testD1();
  const touched: string[] = [];
  const spied: D1Database = {
    ...db,
    prepare: (sql: string) => {
      touched.push(sql);
      return db.prepare(sql);
    },
    batch: db.batch.bind(db),
    exec: db.exec.bind(db),
  } as D1Database;
  await db
    .prepare(
      "INSERT INTO goals (id, source, name, target_cents, current_cents, monthly_planned_cents) VALUES (?, 'manual', ?, ?, 0, 0)",
    )
    .bind(GOAL.id, GOAL.name, GOAL.target_cents)
    .run();
  let n = 0;
  const ledger = d1Ledger(spied, undefined, () => `id${++n}`);
  await ledger.upsertCategories([makeCategory()]);
  touched.length = 0;
  return { db, ledger, touched };
};

const goalRows = (db: D1Database) =>
  db.prepare("SELECT id, name, target_cents FROM goals").all<typeof GOAL>();

describe("ledger without goals", () => {
  it("has no goals in the snapshot and never selects from the table", async () => {
    const { ledger, touched } = await seeded();
    expect(await ledger.snapshot("2026-01-01", "2026-12-31")).not.toHaveProperty("goals");
    expect(touched.filter((sql) => /\bgoals\b/i.test(sql))).toEqual([]);
  });

  it("keeps a stored rule action it no longer knows when another field is edited", async () => {
    const { db, ledger } = await seeded();
    await db
      .prepare(
        "INSERT INTO rules (id, source, criteria_json, actions_json, position) VALUES ('r1', 'monarch', ?, ?, 0)",
      )
      .bind(
        JSON.stringify({ merchant: { op: "eq", value: "Cafe" } }),
        JSON.stringify({ linkGoalId: "monarch:gl1" }),
      )
      .run();
    await ledger.updateRule("r1", { criteria: { merchant: { op: "eq", value: "Cafe 2" } } });
    await ledger.updateRule("r1", { actions: { hide: true } });
    const row = await db.prepare("SELECT actions_json FROM rules WHERE id = 'r1'").first<{
      actions_json: string;
    }>();
    expect(JSON.parse(row?.actions_json ?? "{}")).toEqual({
      linkGoalId: "monarch:gl1",
      hide: true,
    });
  });

  it("leaves a goal change row readable and does not undo it", async () => {
    const { db, ledger, touched } = await seeded();
    await db.batch([
      db.prepare(
        "INSERT INTO change_batches (id, at, actor_json) VALUES ('b1', '2030-01-01T00:00:00Z', '{\"kind\":\"user\"}')",
      ),
      db.prepare(
        `INSERT INTO change_rows (batch_id, tbl, key_json, before_json, after_json, label)
         VALUES ('b1', 'goals', '["g1"]', NULL, '{"id":"g1","name":"Trip"}', 'Trip')`,
      ),
    ]);
    const page = await ledger.changes(null, 10);
    expect(page.batches[0]?.rows[0]).toMatchObject({ entity: "goal", entityId: "g1" });
    touched.length = 0;
    expect((await ledger.undoChange("b1", false)).kind).toBe("stale");
    expect(touched.filter((sql) => /FROM goals|INTO goals|UPDATE goals/i.test(sql))).toEqual([]);
    expect((await goalRows(db)).results).toEqual([GOAL]);
  });
});
