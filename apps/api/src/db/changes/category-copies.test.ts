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
        .prepare("SELECT month FROM budget_lines WHERE category_id = ? ORDER BY month")
        .bind(id)
        .all<{ month: string }>()
    ).results.map((r) => r.month);
  const exists = async () =>
    (await t.db.prepare("SELECT 1 FROM categories WHERE id = ?").bind(id).first()) !== null;
  const together = async (how: string) => {
    if (how !== "singles") return t.together(how, [create, line]);
    await t.store.undoChange(line, false);
    return (await t.store.undoChange(create, false)).kind;
  };
  return { ...t, id, create, line, lines, exists, together };
};

const HOWS = ["group", "session", "singles"];

describe("undoing a new category together with its budget", () => {
  it.each(HOWS)("works by %s for a month before the plan's first, with a gap", async (how) => {
    const t = await made("2026-09");
    const others = await t.shown("2027-01");
    expect(await t.together(how)).toBe("done");
    expect(await t.exists()).toBe(false);
    expect(await t.lines()).toEqual([]);
    const { [t.id]: _, ...kept } = others as Record<string, number>;
    expect(await t.shown("2027-01")).toEqual(kept);
  });

  it.each(HOWS)("works by %s after another edit wrote later months down", async (how) => {
    const t = await made("2026-12");
    t.clock.date = "2027-01-02";
    await t.set("rent", 400, "2026-12");
    expect(await t.together(how)).toBe("done");
    expect(await t.exists()).toBe(false);
    expect(await t.lines()).toEqual([]);
  });

  it("puts everything back on redo, and can be undone again", async () => {
    const t = await made("2026-09");
    await t.together("singles");
    const redo = async () => t.store.undoChange(await t.latest(), false);
    expect((await redo()).kind).toBe("done");
    expect(await t.exists()).toBe(true);
    expect((await t.store.undoGroup([t.create])).kind).toBe("done");
    expect(await t.lines()).toEqual([]);
  });

  it("stops while a budget someone set still names the category", async () => {
    const t = await made("2026-09");
    await t.store.setBudgetLine("2027-03", t.id, 900);
    const before = await t.lines();
    expect((await t.store.undoGroup([t.create, t.line])).kind).toBe("stale");
    expect(await t.lines()).toEqual(before);
  });
});

describe("redoing a merge after a new month opened", () => {
  it.each(["group", "session"])("keeps the merged amount in the new month by %s", async (kind) => {
    const t = await setup("2026-12-15");
    await t.store.mergeCategory("food", "fun");
    const unmerge = (await t.undo(await t.latest())).id;
    const edit = await t.set("rent", 700, "2026-12");
    t.clock.date = "2027-01-02";
    const total = async () =>
      Object.values(await t.shown("2027-01")).reduce((sum, cents) => sum + (cents ?? 0), 0);
    const before = await total();
    expect(await t.together(kind, [unmerge, edit])).toBe("done");
    expect(await total()).toBe(before);
    const redone = (
      await t.db
        .prepare("SELECT id FROM change_batches WHERE undone_by IS NULL ORDER BY seq DESC LIMIT 2")
        .all<{ id: string }>()
    ).results.map((b) => b.id);
    for (const id of redone) expect((await t.store.undoChange(id, false)).kind).toBe("done");
    expect(await total()).toBe(before);
  });
});

describe("a written down line that must not be dropped", () => {
  it.each(["group", "singles"])("keeps money merged into the new category, by %s", async (how) => {
    const t = await setup("2026-12-15");
    const { id: _, ...input } = makeCategory({ name: "Probe" });
    const { id } = await t.store.createCategory(input);
    const create = await t.latest();
    await t.store.mergeCategory("food", id);
    const merge = await t.latest();
    t.clock.date = "2027-01-02";
    await t.set("rent", 700, "2026-12");
    if (how === "group") await t.store.undoGroup([create, merge]);
    else {
      await t.store.undoChange(merge, false);
      await t.store.undoChange(create, false);
    }
    const shown = (await t.shown("2027-01")) as Record<string, number>;
    expect(Object.values(shown)).toContain(30_000);
  });

  it("keeps a line that a group redo brought back", async () => {
    const t = await made("2027-01");
    await t.store.undoGroup([t.line]);
    await t.store.undoGroup([await t.latest()]);
    expect((await t.store.undoChange(t.create, false)).kind).toBe("stale");
    expect(await t.lines()).toContain("2027-01");
  });
});
