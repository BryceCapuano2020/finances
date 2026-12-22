import { monthLines, setPlan } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeCategory } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";
import { budgetLines } from "./write/budget.ts";

const setup = async () => {
  let n = 0;
  const db = testD1();
  const clock = { date: "2026-10-05" };
  const store = d1Ledger(
    db,
    () => `${clock.date}T12:00:00Z`,
    () => `id${++n}`,
  );
  await store.upsertCategories([makeCategory(), makeCategory({ id: "c2", name: "Supermarket" })]);
  await store.setBudgetLine("2026-10", "c1", 40_000);
  await store.setBudgetLine("2026-10", "c2", 500);
  clock.date = "2026-12-15";
  const month = async (m: string) =>
    (
      await db
        .prepare(
          "SELECT category_id, planned_cents FROM budget_lines WHERE month = ? ORDER BY category_id",
        )
        .bind(m)
        .all<{ category_id: string; planned_cents: number }>()
    ).results.map((r) => [r.category_id, r.planned_cents]);
  const batches = async () =>
    (await db.prepare("SELECT id FROM change_batches").all<{ id: string }>()).results.length;
  const shown = async (m: string) =>
    monthLines(await budgetLines(db, [m], clock.date.slice(0, 7)), m)
      .map((l) => [l.categoryId, l.plannedCents])
      .sort();
  const last = async () =>
    (
      (await db
        .prepare("SELECT id FROM change_batches ORDER BY seq DESC LIMIT 1")
        .first<{ id: string }>()) as { id: string }
    ).id;
  return { db, store, month, batches, shown, last, clock };
};

describe("the first edit of a month without a plan", () => {
  it("logs only the edit, and its undo leaves the written-down plan", async () => {
    const { db, store, month, batches } = await setup();
    const before = await batches();
    await store.setBudgetLine("2026-12", "c2", 900);
    expect(await month("2026-12")).toEqual([
      ["c1", 40_000],
      ["c2", 900],
    ]);
    expect((await batches()) - before).toBe(1);
    const { id } = (await db
      .prepare("SELECT id FROM change_batches ORDER BY seq DESC LIMIT 1")
      .first<{ id: string }>()) as { id: string };
    await store.undoChange(id, false);
    expect(await month("2026-12")).toEqual([
      ["c1", 40_000],
      ["c2", 500],
    ]);
  });

  it("removes a derived line, and keeps the last one as zero", async () => {
    const { store, month } = await setup();
    expect(await store.deleteBudgetLine("2026-12", "c1")).toBe(true);
    expect(await month("2026-12")).toEqual([["c2", 500]]);
    expect(await store.deleteBudgetLine("2026-12", "c2")).toBe(true);
    expect(await month("2026-12")).toEqual([["c2", 0]]);
  });

  it("writes nothing for an unknown category or a line that is not there", async () => {
    const { store, month } = await setup();
    expect(await store.setBudgetLine("2026-12", "nope", 1)).toBeNull();
    expect(await store.deleteBudgetLine("2026-12", "nope")).toBe(false);
    expect(await month("2026-12")).toEqual([]);
  });

  it.each([
    [
      900,
      [
        ["c1", 40_000],
        ["c2", 900],
      ],
    ],
    [null, [["c1", 40_000]]],
  ])("does the same through set_plan with %s", async (planned, expected) => {
    const { store, month, batches } = await setup();
    const before = await batches();
    const outcome = await store.run(setPlan, {
      month: "2026-12",
      lines: [{ category: "c2", planned_cents: planned }],
    });
    expect(outcome.ok).toBe(true);
    expect(await month("2026-12")).toEqual(expected);
    expect((await batches()) - before).toBe(1);
  });
});

const OCTOBER = [
  ["c1", 40_000],
  ["c2", 500],
];

const storedMonths = async (db: D1Database) =>
  (
    await db
      .prepare("SELECT DISTINCT month FROM budget_lines ORDER BY month")
      .all<{ month: string }>()
  ).results.map((r) => r.month);

describe("a change to a month that a started month follows", () => {
  it("writes the follower down as it was shown, and undo leaves it", async () => {
    const { db, store, shown, last } = await setup();
    await store.setBudgetLine("2026-10", "c1", 100);
    expect(await shown("2026-11")).toEqual(OCTOBER);
    expect(await shown("2026-12")).toEqual(OCTOBER);
    expect(await storedMonths(db)).toEqual(["2026-10", "2026-11", "2026-12"]);
    await store.undoChange(await last(), false);
    expect(await storedMonths(db)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(await shown("2026-10")).toEqual(OCTOBER);
    expect(await shown("2026-11")).toEqual(OCTOBER);
  });

  it("leaves a month that has not started following the newest plan", async () => {
    const { db, store, shown } = await setup();
    await store.setBudgetLine("2026-12", "c1", 100);
    expect(await storedMonths(db)).toEqual(["2026-10", "2026-12"]);
    expect(await shown("2027-01")).toEqual([
      ["c1", 100],
      ["c2", 500],
    ]);
  });

  it("does so for several lines written at once, with one undo", async () => {
    const { db, store, shown, last } = await setup();
    const outcome = await store.run(setPlan, {
      month: "2026-10",
      lines: [
        { category: "c1", planned_cents: 100 },
        { category: "c2", planned_cents: null },
      ],
    });
    expect(outcome.ok).toBe(true);
    expect(await shown("2026-11")).toEqual(OCTOBER);
    await store.undoChange(await last(), false);
    expect(await storedMonths(db)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(await shown("2026-10")).toEqual(OCTOBER);
  });

  it("keeps the totals of started months through a category merge and its undo", async () => {
    const { db, store, shown } = await setup();
    const merged = await store.mergeCategoryLogged("c2", "c1");
    expect(await shown("2026-12")).toEqual([["c1", 40_500]]);
    expect(await storedMonths(db)).toEqual(["2026-10"]);
    await store.undoChange(merged.changeId as string, false);
    expect(await shown("2026-12")).toEqual(OCTOBER);
    expect(await storedMonths(db)).toEqual(["2026-10"]);
  });

  it("keeps a month that started after the edit it now undoes", async () => {
    const { store, shown, last, clock } = await setup();
    await store.setBudgetLine("2027-01", "c1", 100);
    const january = await last();
    clock.date = "2027-02-10";
    const february = await shown("2027-02");
    await store.undoChange(january, false);
    expect(await shown("2027-02")).toEqual(february);
    expect(await shown("2027-01")).toEqual(OCTOBER);
  });
});

const MONTHS = ["2026-10", "2026-11", "2026-12", "2027-01", "2027-02"];

const seeded = (seed: number) => {
  let state = seed;
  return (below: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
};

const stepsOf = (seed: number) => {
  const pick = seeded(seed);
  return Array.from({ length: 12 }, () => ({
    kind: (["edit", "edit", "edit", "undo", "wait"] as const)[pick(5)] ?? "edit",
    month: MONTHS[pick(MONTHS.length)] ?? "2026-10",
    category: pick(2) ? "c1" : "c2",
    cents: pick(4) ? pick(900) : null,
    index: pick(20),
  }));
};

describe("random edits, undos and passing time", () => {
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))(
    "changes the plan of a started month only by an edit of that month, history %i",
    async (seed) => {
      const { store, shown, last, clock } = await setup();
      await store.upsertCategories([makeCategory({ id: "c3", name: "Rent" })]);
      await store.setBudgetLine("2026-10", "c3", 7);
      const edits: { id: string; month: string }[] = [];
      let now = 0;
      clock.date = `${MONTHS[now]}-15`;
      for (const step of stepsOf(seed)) {
        const started = MONTHS.slice(0, now + 1);
        const before = await Promise.all(started.map(shown));
        let touched: string | undefined;
        if (step.kind === "wait") {
          now = Math.min(now + 1, MONTHS.length - 1);
          clock.date = `${MONTHS[now]}-15`;
        } else if (step.kind === "edit") {
          const top = await last();
          if (step.cents === null) await store.deleteBudgetLine(step.month, step.category);
          else await store.setBudgetLine(step.month, step.category, step.cents);
          touched = step.month;
          const made = await last();
          if (made !== top) edits.push({ id: made, month: step.month });
        } else if (edits.length) {
          const [edit] = edits.splice(step.index % edits.length, 1);
          if (edit) {
            await store.undoChange(edit.id, false);
            touched = edit.month;
          }
        }
        const after = await Promise.all(started.map(shown));
        for (const [i, month] of started.entries())
          if (month !== touched) expect(after[i]).toEqual(before[i]);
      }
    },
  );
});
