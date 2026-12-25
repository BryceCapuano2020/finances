import { describe, expect, it } from "vitest";
import { setup } from "../../../test/plan.ts";
import { pruneChanges } from "../changes/index.ts";
import { ROLL_START } from "./plan-history.ts";

type App = Awaited<ReturnType<typeof setup>>;

const rows = async <T = Record<string, unknown>>(t: App, sql: string) =>
  (await t.db.prepare(sql).all<T>()).results;

const downs = (t: App) =>
  rows(t, "SELECT batch_id, month, source_month FROM plan_write_downs ORDER BY month");

const leftOut = (t: App) =>
  rows(t, "SELECT batch_id, month, category_id FROM plan_left_out ORDER BY category_id");

const start = async (t: App) => {
  const [row] = await rows<{ after_seq: number; lines_json: string }>(
    t,
    "SELECT * FROM plan_start",
  );
  return row && { after: row.after_seq, lines: sortedLines(JSON.parse(row.lines_json)) };
};

const sortedLines = (lines: unknown[][]) => lines.map((l) => l.join(" ")).sort();

const stored = async (t: App) =>
  sortedLines(
    (
      await rows(t, "SELECT month, category_id, planned_cents, rollover_cents FROM budget_lines")
    ).map((r) => Object.values(r)),
  );

const age = (t: App, ids: string[]) =>
  t.db
    .prepare(
      "UPDATE change_batches SET at = '2024-01-01T00:00:00.000Z' WHERE id IN (SELECT value FROM json_each(?))",
    )
    .bind(JSON.stringify(ids))
    .run();

const prune = (t: App) => t.db.batch(pruneChanges(t.db, "2026-12-15T00:00:00.000Z"));

const seq = async (t: App, id: string) =>
  (await rows<{ seq: number }>(t, `SELECT seq FROM change_batches WHERE id = '${id}'`))[0]?.seq;

describe("months written down", () => {
  it("are recorded with their change and the month they copy", async () => {
    const t = await setup("2027-02-10");
    const id = await t.set("food", 41_000, "2027-01");
    expect(await downs(t)).toEqual([
      { batch_id: id, month: "2027-01", source_month: "2026-11" },
      { batch_id: id, month: "2027-02", source_month: "2026-11" },
    ]);
  });

  it("add no record to an edit of a month that has lines", async () => {
    const t = await setup("2026-11-10");
    await t.set("food", 41_000, "2026-11");
    expect(await downs(t)).toEqual([]);
  });

  it("are recorded for a command, under the id it reports", async () => {
    const t = await setup();
    const id = await t.plan([["food", 41_000]], "2027-01");
    expect(await downs(t)).toContainEqual({
      batch_id: id,
      month: "2027-01",
      source_month: "2026-11",
    });
  });

  it("are recorded under the undo that wrote them", async () => {
    const t = await setup("2026-11-10");
    const id = await t.set("food", 41_000, "2026-11");
    t.clock.date = "2027-01-10";
    const undo = await t.undo(id);
    expect((await downs(t)).map((r) => [r.batch_id, r.month])).toEqual([
      [undo.id, "2026-12"],
      [undo.id, "2027-01"],
    ]);
  });

  it("stay within D1's limits for years of following months", async () => {
    const t = await setup("2031-11-10");
    await t.set("food", 41_000, "2026-11");
    expect(await downs(t)).toHaveLength(60);
  });
});

describe("lines a partial undo left out", () => {
  const partly = async () => {
    const t = await setup("2026-11-10");
    const first = await t.plan(
      [
        ["food", 41_000],
        ["fun", 6_000],
      ],
      "2026-11",
    );
    await t.set("fun", 7_000, "2026-11");
    return { t, first };
  };

  it("are recorded under the undo", async () => {
    const { t, first } = await partly();
    const undo = await t.undo(first);
    expect(await leftOut(t)).toEqual([{ batch_id: undo.id, month: "2026-11", category_id: "fun" }]);
  });

  it.each(["group", "session"])("are recorded for a %s undo", async (kind) => {
    const { t, first } = await partly();
    const other = await t.set("rent", 90_000, "2026-11");
    await t.together(kind, [first, other]);
    expect((await leftOut(t)).map((r) => r.category_id)).toEqual(["fun"]);
  });

  it("keeps the changes a group undo took back", async () => {
    const { t, first } = await partly();
    const other = await t.set("rent", 90_000, "2026-11");
    await t.together("group", [first, other]);
    const targets = await rows(t, "SELECT target_id FROM plan_undo_targets ORDER BY target_id");
    expect(targets.map((r) => r.target_id).sort()).toEqual([first, other].sort());
  });
});

describe("the starting plan", () => {
  it("rolls forward to just after the pruned changes, not to today's plan", async () => {
    const t = await setup("2027-02-10");
    const old = await t.set("food", 41_000, "2026-11");
    const after = await stored(t);
    await t.set("food", 42_000, "2026-11");
    await t.set("fun", null, "2027-01");
    await t.set("rent", 90_000, "2027-03");
    const setupIds = (await t.store.changes(null, 50)).batches.map((b) => b.id).slice(3);
    await age(t, setupIds);
    const cut = await seq(t, old);
    await prune(t);
    expect(await start(t)).toEqual({ after: cut, lines: after });
  });

  it("keeps a month that was emptied and written down again since", async () => {
    const t = await setup("2026-12-10");
    const setupIds = (await t.store.changes(null, 50)).batches.map((b) => b.id);
    const last = setupIds[0] as string;
    const then = await stored(t);
    await t.set("food", 41_000, "2026-12");
    for (const category of ["rent", "food", "fun"] as const) await t.set(category, null, "2026-11");
    await t.set("food", 7_000, "2026-10");
    await t.set("food", 8_000, "2026-10");
    await age(t, setupIds);
    const cut = await seq(t, last);
    await prune(t);
    expect(await start(t)).toEqual({ after: cut, lines: then });
  });

  it("looks only at changes old enough to prune", async () => {
    const t = await setup();
    const plan = await t.db
      .prepare(`EXPLAIN QUERY PLAN ${ROLL_START}`)
      .bind("2024-01-01T00:00:00.000Z")
      .all<{ detail: string }>();
    const scan = plan.results.map((r) => r.detail).filter((d) => d.startsWith("SEARCH b "));
    expect(scan).toEqual([expect.stringContaining("change_batches_at")]);
  });

  it("is left alone when nothing pruned touched the plan", async () => {
    const t = await setup();
    await prune(t);
    expect(await start(t)).toBeUndefined();
  });

  it("drops the records of pruned changes", async () => {
    const t = await setup("2027-02-10");
    const id = await t.set("food", 41_000, "2027-01");
    await age(t, [id]);
    await prune(t);
    expect(await downs(t)).toEqual([]);
  });

  it("starts again when a Monarch sync changes the plan, and only then", async () => {
    const t = await setup("2026-11-10");
    const line = { month: "2027-05", categoryId: "food", plannedCents: 500, rolloverCents: 20 };
    await t.store.replaceBudget("2027-05", [line]);
    const after = (await rows<{ seq: number }>(t, "SELECT MAX(seq) seq FROM change_batches"))[0]
      ?.seq;
    expect(await start(t)).toEqual({ after, lines: await stored(t) });
    await t.set("food", 41_000, "2026-11");
    await t.store.replaceBudget("2027-05", [line]);
    expect((await start(t))?.after).toBe(after);
    await t.store.replaceBudget("2027-05", [{ ...line, plannedCents: 600 }]);
    expect((await start(t))?.after).toBe((after ?? 0) + 1);
  });
});
