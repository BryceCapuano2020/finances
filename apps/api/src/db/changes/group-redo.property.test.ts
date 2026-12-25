import { addMonths, setPlan } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeCategory } from "../../../test/builders.ts";
import { CATEGORIES, seeded, setup } from "../../../test/plan.ts";

const MONTHS = ["2026-10", "2026-11", "2026-12", "2027-01"];
const RUNS = 150;

const world = async (stored = MONTHS) => {
  const t = await setup("2027-01-15");
  for (const month of stored) for (const id of CATEGORIES) await t.set(id, 1_000, month);
  const lines = async () =>
    (
      await t.db
        .prepare(
          "SELECT month, category_id, planned_cents, rollover_cents FROM budget_lines ORDER BY 1, 2",
        )
        .all()
    ).results.map((r) => Object.values(r).join(" "));
  const categories = async () =>
    (
      await t.db.prepare("SELECT id, name FROM categories ORDER BY id").all<{ id: string }>()
    ).results.map((r) => r.id);
  const plan = async () => Promise.all(MONTHS.map((m) => t.shown(m)));
  const newest = async () => {
    const id = await t.latest();
    const row = await t.db
      .prepare("SELECT undone_by FROM change_batches WHERE id = ?")
      .bind(id)
      .first<{ undone_by: string | null }>();
    return { id, undone: row?.undone_by };
  };
  return { ...t, lines, categories, months: plan, newest };
};

type World = Awaited<ReturnType<typeof world>>;

const act = async (t: World, pick: (below: number) => number) => {
  const ids = await t.categories();
  const one = () => ids[pick(ids.length)] ?? "";
  const month = MONTHS[pick(MONTHS.length)] ?? "";
  const before = await t.latest();
  const kind = pick(7);
  const made = [
    async () => t.store.mergeCategory(one(), one()),
    async () => t.store.setBudgetLine(month, one(), 100 * (1 + pick(50))),
    async () => t.store.deleteBudgetLine(month, one()),
    async () => {
      const { id: _, ...input } = makeCategory({ name: `New ${pick(1_000_000)}` });
      const { id } = await t.store.createCategory(input);
      const create = await t.latest();
      await t.store.setBudgetLine(month, id, 100 * (1 + pick(50)));
      return create;
    },
    async () => {
      const last = await t.shown(addMonths(month, -1));
      const lines = Object.entries(last).map(([category, planned_cents]) => ({
        category,
        planned_cents: planned_cents ?? null,
      }));
      if (!lines.length) return null;
      const copied = await t.store.run(setPlan, { month, lines });
      expect(copied).toMatchObject({ ok: true });
      return copied;
    },
    async () => t.store.updateCategory(one(), { name: `Named ${pick(1_000_000)}` }),
    async () => t.store.mergeCategory(one(), one()),
  ][kind];
  const result = await made?.();
  const after = await t.latest();
  if (after === before) return [];
  return kind === 3 ? [result as string, after] : [after];
};

const redoes = async (seed: number, stored: string[]) => {
  const t = await world(stored);
  const pick = seeded(seed);
  const ids: string[] = [];
  for (let i = 2 + pick(5); i > 0; i -= 1) ids.push(...(await act(t, pick)));
  if (!ids.length) return "nothing";
  const start = { lines: await t.lines(), shown: await t.months() };
  if ((await t.store.undoGroup(ids)).kind !== "done") return "undo refused";
  const undone = { lines: await t.lines(), shown: await t.months() };
  const redo = await t.store.undoChange((await t.newest()).id, false);
  if (redo.kind !== "done") {
    expect({ seed, lines: await t.lines() }).toEqual({ seed, lines: undone.lines });
    return "redo refused";
  }
  expect({ seed, skipped: redo.skipped, shown: await t.months() }).toEqual({
    seed,
    skipped: [],
    shown: start.shown,
  });
  const after = await t.lines();
  expect({ seed, lost: start.lines.filter((l) => !after.includes(l)) }).toEqual({ seed, lost: [] });
  if (stored === MONTHS) expect({ seed, lines: after }).toEqual({ seed, lines: start.lines });
  const again = await t.store.undoChange((await t.newest()).id, false);
  if (again.kind !== "done") return "second undo refused";
  expect({ seed, shown: await t.months() }).toEqual({ seed, shown: undone.shown });
  return "compared";
};

describe("undo, redo and undo again of any group", () => {
  it.each([
    ["every month stored", MONTHS],
    ["months that follow the first", MONTHS.slice(0, 1)],
  ])("leaves the plan as it was, with %s", { timeout: 120_000 }, async (_, stored) => {
    const ended = new Map<string, number>();
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const how = await redoes(seed, stored);
      ended.set(how, (ended.get(how) ?? 0) + 1);
    }
    console.log(Object.fromEntries(ended));
    expect(ended.get("compared")).toBeGreaterThan(RUNS / 4);
  });
});

const totals = async (t: World) =>
  (await t.months()).map((month) => Object.values(month).reduce((sum, c) => sum + (c ?? 0), 0));

const redoesOverAnEdit = async (seed: number) => {
  const t = await world();
  const pick = seeded(seed);
  const ids: string[] = [];
  for (let i = 2 + pick(5); i > 0; i -= 1) ids.push(...(await act(t, pick)));
  if (!ids.length) return;
  const start = await totals(t);
  if ((await t.store.undoGroup(ids)).kind !== "done") return;
  const group = (await t.newest()).id;
  const undone = await totals(t);
  const names = await t.categories();
  const month = MONTHS[pick(MONTHS.length)] ?? "";
  await t.store.setBudgetLine(month, names[pick(names.length)] ?? "", 7 * (1 + pick(900)));
  const edited = await totals(t);
  const lines = await t.lines();
  const redo = await t.store.undoChange(group, false);
  if (redo.kind !== "done") expect({ seed, lines: await t.lines() }).toEqual({ seed, lines });
  else if (!redo.skipped.length)
    expect({ seed, totals: await totals(t) }).toEqual({
      seed,
      totals: start.map((sum, i) => sum + (edited[i] ?? 0) - (undone[i] ?? 0)),
    });
};

describe("redoing a group after a plan line was edited", () => {
  it("neither loses nor doubles an amount", { timeout: 120_000 }, async () => {
    for (let seed = 1; seed <= RUNS * 2; seed += 1) await redoesOverAnEdit(seed);
  });
});

describe("undoing a merge after a new amount was typed for the target", () => {
  it("brings the merged category back, keeps the typed amount and says so", async () => {
    const t = await world();
    await t.store.mergeCategory("rent", "fun");
    const merge = await t.latest();
    await t.set("fun", 300, "2026-11");
    const undo = await t.store.undoChange(merge, false);
    expect(undo).toMatchObject({ kind: "done" });
    expect(undo.kind === "done" && undo.skipped).toMatchObject([{ entity: "budget_line" }]);
    expect(await t.lines()).toContain("2026-11 rent 1000 0");
    expect(await t.lines()).toContain("2026-11 fun 300 0");
  });
});

describe("a redo of a merge moves what the plan holds now", () => {
  const cleared = async () => {
    const t = await world();
    await t.set("food", 2_031, "2027-01");
    await t.store.mergeCategory("food", "fun");
    const merge = await t.latest();
    await t.set("fun", null, "2027-01");
    await t.store.undoChange(merge, false);
    expect(await t.lines()).toContain("2027-01 food 2031 0");
    return { ...t, undone: await t.latest() };
  };

  it.each([
    ["was cleared", null, 2_031],
    ["holds an amount set since", 900, 2_931],
  ])("when the target's line %s", async (_, set, cents) => {
    const t = await cleared();
    if (set !== null) await t.set("fun", set, "2027-01");
    const before = await totals(t);
    expect((await t.store.undoChange(t.undone, false)).kind).toBe("done");
    expect(await t.lines()).toContain(`2027-01 fun ${cents} 0`);
    expect(await t.categories()).not.toContain("food");
    expect(await totals(t)).toEqual(before);
  });

  it.each([
    ["set", [700], [], 2_731],
    ["set, then set again after the undo", [700], [900], 2_931],
    ["set, then cleared", [700, null], [], 2_031],
  ])("when the target's line was %s", async (_, before, later, cents) => {
    const t = await world();
    await t.set("food", 2_031, "2027-01");
    await t.store.mergeCategory("food", "fun");
    const merge = await t.latest();
    for (const amount of before) await t.set("fun", amount, "2027-01");
    await t.store.undoChange(merge, false);
    const undone = await t.latest();
    for (const amount of later) await t.set("fun", amount, "2027-01");
    const sums = await totals(t);
    expect((await t.store.undoChange(undone, false)).kind).toBe("done");
    expect(await t.lines()).toContain(`2027-01 fun ${cents} 0`);
    expect(await totals(t)).toEqual(sums);
  });

  const merged = async (category: "fun" | "rent") => {
    const t = await world();
    await t.store.mergeCategory("food", "fun");
    const merge = await t.latest();
    const set = await t.set(category, 300, "2027-01");
    expect((await t.store.undoGroup([merge, set])).kind).toBe("done");
    return { ...t, undone: (await t.newest()).id };
  };

  it("brings back an amount typed on another category", async () => {
    const t = await merged("rent");
    expect((await t.store.undoChange(t.undone, false)).kind).toBe("done");
    expect(await t.lines()).toContain("2027-01 rent 300 0");
    expect(await t.lines()).toContain("2027-01 fun 2000 0");
  });

  it("is refused where a typed amount and the merge disagree", async () => {
    const t = await merged("fun");
    await t.set("fun", 900, "2027-01");
    const before = await t.lines();
    expect((await t.store.undoChange(t.undone, false)).kind).toBe("stale");
    expect(await t.lines()).toEqual(before);
  });
});

describe("five turns of undo and redo", () => {
  const turns = async (t: World, ids: string[], start: string[]) => {
    expect((await t.store.undoGroup(ids)).kind).toBe("done");
    const undone = await t.lines();
    for (let turn = 1; turn <= 5; turn += 1) {
      for (const lines of [start, undone]) {
        const outcome = await t.store.undoChange((await t.newest()).id, false);
        const now = await t.lines();
        expect({ turn, kind: outcome.kind, now }).toEqual({ turn, kind: "done", now: lines });
      }
    }
  };

  it.each([
    ["cleared", null],
    ["set", 300],
  ])("keeps an amount %s before a merge", async (_, cents) => {
    const t = await world();
    await t.set("rent", 1_031, "2027-01");
    const edit = await t.set("rent", cents, "2027-01");
    await t.store.mergeCategory("rent", "food");
    const merge = await t.latest();
    await turns(t, [edit, merge], await t.lines());
  });

  it.each([
    ["set", 1_700],
    ["cleared", null],
  ])("loses no amount %s on the target between two merges", async (_, cents) => {
    const t = await world();
    await t.store.mergeCategory("rent", "fun");
    const first = await t.latest();
    await t.set("fun", cents, "2027-01");
    await t.store.mergeCategory("food", "fun");
    const second = await t.latest();
    const before = await t.lines();
    const outcome = await t.store.undoGroup([first, second]);
    expect(outcome.kind).toBe("stale");
    expect(await t.lines()).toEqual(before);
  });
});

describe("a group that leaves out changes made between its members", () => {
  const skipping = async (steps: (t: World) => Promise<string[]>) => {
    const t = await world();
    const ids = await steps(t);
    const lines = await t.lines();
    expect((await t.store.undoGroup(ids, true)).kind).toBe("stale");
    expect((await t.store.undoGroup(ids)).kind).toBe("stale");
    expect(await t.lines()).toEqual(lines);
  };
  const undone = async (t: World, id: string) => {
    await t.store.undoChange(id, false);
    return t.latest();
  };
  const grouped = async (t: World, ids: string[]) => {
    await t.store.undoGroup(ids);
    return t.latest();
  };
  const merged = async (t: World, from: string, into: string) => {
    await t.store.mergeCategory(from, into);
    return t.latest();
  };

  it("is refused when they merged another category into a merged one", async () => {
    await skipping(async (t) => {
      const first = await merged(t, "food", "rent");
      const back = await undone(t, first);
      const second = await merged(t, "fun", "food");
      return [first, await grouped(t, [back, second])];
    });
  });

  it("is refused when they merged away a category that had been set", async () => {
    await skipping(async (t) => {
      const high = await t.set("fun", 8_000, "2026-11");
      const low = await t.set("fun", 5_000, "2026-11");
      const back = await undone(t, low);
      const merge = await merged(t, "fun", "rent");
      return [back, await grouped(t, [high, merge])];
    });
  });
});

describe("a session undo of a merge and a set amount", () => {
  it("is redone change by change without losing the amount", async () => {
    const t = await world();
    await t.store.mergeCategory("rent", "fun");
    const merge = await t.latest();
    const edit = await t.set("food", 4_200, "2026-11");
    const start = await t.lines();
    expect(await t.together("session", [merge, edit])).toBe("done");
    const undos = await t.db
      .prepare("SELECT id FROM change_batches WHERE undoes IS NOT NULL ORDER BY seq DESC")
      .all<{ id: string }>();
    for (const { id } of undos.results)
      expect((await t.store.undoChange(id, false)).kind).toBe("done");
    expect(await t.lines()).toEqual(start);
  });
});

describe("a group redo of a merge and a set amount", () => {
  const made = async (set: "food" | "fun") => {
    const t = await world();
    await t.store.mergeCategory("rent", "fun");
    const merge = await t.latest();
    const edit = await t.set(set, 4_200, "2026-11");
    const start = await t.lines();
    await t.store.undoGroup([merge, edit]);
    return { ...t, start };
  };

  it.each(["food", "fun"] as const)("keeps the amount typed for %s", async (set) => {
    const t = await made(set);
    expect((await t.store.undoChange((await t.newest()).id, false)).kind).toBe("done");
    expect(await t.lines()).toEqual(t.start);
  });

  it.each([
    ["a group undo", 4_200],
    ["a partial undo", 5_200],
  ])("undoes %s together with a later edit to a merged line", async (how, cents) => {
    const t = await world();
    await t.store.mergeCategory("rent", "fun");
    const merge = await t.latest();
    const edit = await t.set("fun", 4_200, "2026-11");
    if (how === "a group undo") await t.store.undoGroup([merge, edit]);
    else await t.store.undoChange(merge, false);
    const undo = await t.latest();
    const later = await t.set("rent", 5_100, "2026-11");
    expect((await t.store.undoGroup([undo, later])).kind).toBe("done");
    expect(await t.categories()).not.toContain("rent");
    expect(await t.lines()).toContain(`2026-11 fun ${cents} 0`);
  });

  it("is refused when the merged lines were edited since the undo", async () => {
    const t = await made("fun");
    const group = (await t.newest()).id;
    await t.set("rent", 5_100, "2026-11");
    const before = await t.lines();
    expect((await t.store.undoChange(group, false)).kind).toBe("stale");
    expect(await t.lines()).toEqual(before);
  });
});
