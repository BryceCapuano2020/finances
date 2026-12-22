import { monthLines, setPlan } from "@finances/core";
import { describe, expect, it } from "vitest";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import {
  BASE,
  CATEGORIES,
  type Category,
  type Change,
  MONTHS,
  model,
  seeded,
  setup,
} from "../../test/plan.ts";
import { budgetLines } from "./write/budget.ts";

describe("writing a month that was following an earlier one", () => {
  it("logs only the line whose amount changed", async () => {
    const { store, plan, stored } = await setup();
    const id = await plan([
      ["rent", 120_000],
      ["food", BASE.food],
    ]);
    const [batch] = await store.changeBatches([id]);
    expect(batch?.rows.map((r) => [r.entityId, r.field])).toEqual([
      ["2027-01|rent", "planned_cents"],
    ]);
    expect(await stored()).toBe(3);
  });

  it("writes nothing when no amount changes", async () => {
    const { plan, set, stored, batches } = await setup();
    const before = await batches();
    await plan([["food", BASE.food]]);
    await set("rent", BASE.rent);
    expect(await stored()).toBe(0);
    expect(await batches()).toBe(before);
  });

  it("removes a followed line through set_plan", async () => {
    const { plan, shown } = await setup();
    await plan([["rent", null]]);
    expect(await shown()).toEqual({ food: BASE.food, fun: BASE.fun });
  });

  it("writes nothing down when the edit is refused", async () => {
    const { store, stored } = await setup();
    const outcome = await store.run(
      setPlan,
      { month: "2027-01", lines: [{ category: "rent", planned_cents: 1 }] },
      { expected: { "2027-01|rent": { planned_cents: 2 } } },
    );
    expect(outcome.ok).toBe(false);
    expect(await stored()).toBe(0);
  });
});

describe("undoing changes to a month that was following", () => {
  it.each([
    ["food", 40_000],
    ["fun", 1],
  ] as const)("takes back only the first edit after an edit of %s", async (category, cents) => {
    const { shown, set, undo } = await setup();
    const rent = await set("rent", 120_000);
    await set(category, cents);
    await undo(rent);
    expect(await shown()).toEqual({ ...BASE, [category]: cents });
  });

  it("keeps a hand edit of a line the assistant wrote unchanged", async () => {
    const { shown, plan, set, undo } = await setup();
    const assistant = await plan([
      ["rent", 120_000],
      ["food", BASE.food],
    ]);
    await set("food", 45_000);
    const res = await undo(assistant);
    expect(res).toMatchObject({ status: 200, skipped: [] });
    expect(await shown()).toEqual({ ...BASE, food: 45_000 });
  });

  it.each([
    ["first then second", [0, 1]],
    ["second then first", [1, 0]],
  ])("returns both edits, %s, and keeps the month's own lines", async (_, order) => {
    const { shown, set, undo, stored } = await setup();
    const ids = [await set("rent", 120_000), await set("food", 40_000)];
    for (const i of order) await undo(ids[i] as string);
    expect(await shown()).toEqual(BASE);
    expect(await stored()).toBe(3);
  });

  it.each(["group", "session"])("returns both edits through a %s undo", async (kind) => {
    const { shown, set, undo, together, stored } = await setup();
    const ids = [await set("rent", 120_000), await set("food", 40_000)];
    expect(await together(kind, ids)).toBe("done");
    expect(await shown()).toEqual(BASE);
    expect(await stored()).toBe(3);
    const rent = await set("rent", 130_000);
    await set("food", 50_000);
    await undo(rent);
    expect(await shown()).toEqual({ ...BASE, food: 50_000 });
  });

  it("redoes and undoes again", async () => {
    const { shown, set, undo } = await setup();
    const rent = await set("rent", 120_000);
    await set("food", 40_000);
    const undone = await undo(rent);
    const redone = await undo(undone.id);
    expect(await shown()).toEqual({ ...BASE, rent: 120_000, food: 40_000 });
    await undo(redone.id);
    expect(await shown()).toEqual({ ...BASE, food: 40_000 });
  });

  it("brings a cleared line back", async () => {
    const { shown, set, undo } = await setup();
    const rent = await set("rent", null);
    await set("food", 40_000);
    await undo(rent);
    expect(await shown()).toEqual({ ...BASE, food: 40_000 });
  });

  it("takes back copy_last_month without moving what it did not add", async () => {
    const f = await writeFixture();
    await f.ledger.setBudgetLine("2030-02", "c2", 30_000);
    const call = async (name: string, args: unknown) => {
      const out = await f.call(name, args);
      return out.ok ? out.value : undefined;
    };
    const set = await call("set_plan", {
      month: "2030-03",
      lines: [{ category: "c1", planned_cents: 12_000 }],
    });
    expect(await call("set_plan", { month: "2030-03", copy_last_month: true })).toBeUndefined();
    expect((await call("undo_change", { change_id: set?.change_id }))?.rows_changed).toBe(1);
    const lines = await budgetLines(f.db, ["2030-03"], "2030-02");
    expect(monthLines(lines, "2030-03").map((l) => [l.categoryId, l.plannedCents])).toEqual([
      ["c1", 10_000],
      ["c2", 30_000],
    ]);
  });
});

describe("a started month that follows a month about to change", () => {
  it("stays through a set, an undo, a redo, a later set and an undo of the redo", async () => {
    const { shown, set, undo } = await setup("2027-03-10", "2027-01");
    const february = await shown("2027-02");
    const edit = await set("rent", 110_000);
    const redone = await undo((await undo(edit)).id);
    await set("rent", 120_000);
    await undo(redone.id);
    expect(await shown("2027-02")).toEqual(february);
  });

  it.each(["one", "group", "session"])(
    "stays when it started after the edit a %s undo takes back",
    async (kind) => {
      const { shown, set, undo, together, clock } = await setup("2027-01-10", "2027-01");
      const ids = [await set("rent", 110_000), await set("food", 40_000)];
      clock.date = "2027-02-10";
      const february = await shown("2027-02");
      if (kind === "one") await undo(ids[0] as string);
      else await together(kind, ids);
      expect(await shown("2027-02")).toEqual(february);
    },
  );

  it.each(["one", "group", "session"])(
    "keeps its other lines when a %s redo writes into it",
    async (kind) => {
      const { store, shown, undo, together, clock, latest } = await setup("2027-03-10", "2027-04");
      await store.setBudgetLine("2027-03", "rent", 50_000);
      const first = await latest();
      await store.setBudgetLine("2027-03", "fun", 1);
      const second = await latest();
      await undo(second);
      const undone = (await undo(first)).id;
      clock.date = "2027-03-11";
      await store.run(setPlan, {
        month: "2027-01",
        lines: [
          { category: "rent", planned_cents: BASE.rent },
          { category: "food", planned_cents: BASE.food },
        ],
      });
      if (kind === "one") await undo(undone);
      else await together(kind, [undone]);
      expect(await shown("2027-03")).toEqual({ rent: 50_000, food: BASE.food });
    },
  );

  it("writes nothing when the undo is refused", async () => {
    const { set, undo, stored, clock } = await setup("2027-01-10", "2027-01");
    const first = await set("rent", 110_000);
    await set("rent", 120_000);
    clock.date = "2027-02-10";
    expect((await undo(first)).status).toBe(409);
    expect(await stored("2027-02")).toBe(0);
  });
});

describe("random sets, clears, undos, redos and passing time", () => {
  it.each(Array.from({ length: 150 }, (_, i) => i + 1))(
    "changes only the lines of each change, history %i",
    async (seed) => {
      const { set, undo, shown, latest, clock } = await setup("2026-10-15", "2026-10");
      const pick = seeded(seed);
      const m = model();
      const changes: Change[] = [];
      let now = 0;
      for (let step = 0; step < 18; step += 1) {
        const today = MONTHS[now] as string;
        const started = MONTHS.slice(0, now + 1);
        const before = await Promise.all(started.map(shown));
        let edited = "";
        const roll = pick(9);
        if (roll === 0) {
          now = Math.min(now + 1, MONTHS.length - 1);
          clock.date = `${MONTHS[now]}-15`;
        } else if (roll < 6) {
          const month = MONTHS[pick(MONTHS.length)] as string;
          const category = CATEGORIES[pick(CATEGORIES.length)] as Category;
          const was = m.shown(month)[category];
          const only = Object.keys(m.shown(month)).length === 1;
          const typed = pick(6) ? 1_000 + step : was;
          const cents = pick(4) && typed !== undefined ? typed : null;
          const next = cents ?? (only && was !== undefined && month > "2026-10" ? 0 : undefined);
          const top = await latest();
          const id = await set(category, cents, month);
          expect(id === top).toBe(next === was);
          if (next !== was) {
            m.writeDown(month, today);
            changes.push({ month, category, before: was, after: next, id });
            m.put(month, category, next);
            edited = month;
          }
        } else {
          const able = changes.filter((c) => !c.undoneBy);
          const change = able[able.length - 1 - (pick(3) ? 0 : pick(able.length || 1))];
          if (!change) continue;
          const fits = m.own.get(change.month)?.[change.category] === change.after;
          const res = await undo(change.id);
          expect(res.status).toBe(fits ? 200 : 409);
          if (fits) {
            m.writeDown(change.month, today);
            const was = m.own.get(change.month)?.[change.category];
            m.put(change.month, change.category, change.before);
            for (const c of changes) if (c.undoneBy === change.id) delete c.undoneBy;
            change.undoneBy = res.id;
            changes.push({
              month: change.month,
              category: change.category,
              before: was,
              after: change.before,
              id: res.id,
            });
            edited = change.month;
          }
        }
        for (const month of MONTHS) expect(await shown(month), month).toEqual(m.shown(month));
        for (const [i, month] of started.entries())
          if (month !== edited) expect(await shown(month), month).toEqual(before[i]);
      }
    },
  );
});
