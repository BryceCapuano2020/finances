import { describe, expect, it } from "vitest";
import { makeCategory } from "../../../test/builders.ts";
import { setup } from "../../../test/plan.ts";

const made = async (month: string) => {
  const t = await setup();
  const { id: _, ...input } = makeCategory({ name: "Probe" });
  const { id } = await t.store.createCategory(input);
  const create = await t.latest();
  await t.store.setBudgetLine(month, id, 700);
  const line = await t.latest();
  const lines = async () =>
    (
      await t.db
        .prepare("SELECT month, category_id, planned_cents FROM budget_lines ORDER BY 1, 2")
        .all()
    ).results;
  const exists = async () =>
    (await t.db.prepare("SELECT 1 FROM categories WHERE id = ?").bind(id).first()) !== null;
  return { ...t, id, create, line, lines, exists };
};

describe.each(["group", "session"])("undoing a new category and its budget by %s", (how) => {
  it("works for a month before the plan's first, with a gap", async () => {
    const t = await made("2026-09");
    const { [t.id]: _, ...kept } = (await t.shown("2027-01")) as Record<string, number>;
    const gap = await t.shown("2026-10");
    expect(gap).toEqual({ [t.id]: 700 });
    expect(await t.together(how, [t.create, t.line])).toBe("done");
    expect(await t.exists()).toBe(false);
    expect((await t.lines()).map((l) => l.month)).toEqual(["2026-11", "2026-11", "2026-11"]);
    expect(await t.shown("2026-10")).toEqual({});
    expect(await t.shown("2027-01")).toEqual(kept);
  });

  it("stops while a budget set apart from it names the category", async () => {
    const t = await made("2026-09");
    await t.store.setBudgetLine("2027-03", t.id, 900);
    const before = await t.lines();
    expect(await t.together(how, [t.create, t.line])).toBe("stale");
    expect(await t.lines()).toEqual(before);
  });

  it("stops when a gap month would fall back to an older plan", async () => {
    const t = await made("2026-09");
    await t.store.setBudgetLine("2026-08", "food", 900);
    const before = await t.lines();
    expect(await t.together(how, [t.create, t.line])).toBe("stale");
    expect(await t.lines()).toEqual(before);
  });

  it("stops when a later month shows only the new category over cleared lines", async () => {
    const t = await made("2026-12");
    for (const id of ["rent", "food", "fun"] as const) await t.set(id, null, "2026-12");
    t.clock.date = "2027-01-02";
    const before = await t.lines();
    expect(await t.together(how, [t.create, t.line])).toBe("stale");
    expect(await t.lines()).toEqual(before);
  });

  it("stops when later months would be written without it, past what a redo restores", async () => {
    const t = await made("2026-12");
    t.clock.date = "2027-02-15";
    const before = await t.lines();
    expect(await t.together(how, [t.create, t.line])).toBe("stale");
    expect(await t.lines()).toEqual(before);
  });

  it("stops while its first budget is not part of the undo", async () => {
    const t = await made("2026-09");
    await t.store.setBudgetLine("2026-08", t.id, 900);
    const before = await t.lines();
    expect(await t.together(how, [t.create, t.line])).toBe("stale");
    expect(await t.lines()).toEqual(before);
    expect(await t.exists()).toBe(true);
  });
});

describe("after undoing a new category and its budget", () => {
  it("brings both back when the undo is undone", async () => {
    const t = await made("2026-09");
    const before = await t.shown("2026-10");
    await t.store.undoGroup([t.create, t.line]);
    expect((await t.store.undoChange(await t.latest(), false)).kind).toBe("done");
    expect(await t.exists()).toBe(true);
    expect(await t.shown("2026-10")).toEqual(before);
  });

  it("keeps the copy when only the budget is undone", async () => {
    const t = await made("2026-09");
    await t.store.undoChange(t.line, false);
    expect(await t.shown("2026-10")).toEqual({ [t.id]: 700 });
  });

  it("never drops money merged into the new category", async () => {
    const t = await setup("2026-12-15");
    const { id: _, ...input } = makeCategory({ name: "Probe" });
    const { id } = await t.store.createCategory(input);
    const create = await t.latest();
    await t.store.setBudgetLine("2026-09", id, 700);
    const line = await t.latest();
    await t.store.mergeCategory("food", id);
    const total = async (month: string) =>
      Object.values(await t.shown(month)).reduce((sum, cents) => sum + (cents ?? 0), 0);
    const before = [await total("2026-10"), await total("2027-01")];
    expect((await t.store.undoGroup([create, line])).kind).toBe("stale");
    expect([await total("2026-10"), await total("2027-01")]).toEqual(before);
  });
});
