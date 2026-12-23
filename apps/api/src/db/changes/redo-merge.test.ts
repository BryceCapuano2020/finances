import type { ChangeRow } from "@finances/core";
import { describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { racing } from "../../../test/changes/race.ts";
import { setup } from "../../../test/plan.ts";
import { d1Ledger } from "../ledger.ts";

const unmerged = async () => {
  const t = await setup();
  await t.store.mergeCategory("food", "fun");
  const merged = await t.undo(await t.latest());
  expect(merged.status).toBe(200);
  await t.set("rent", 400, "2027-02");
  return { ...t, unmerge: merged.id };
};

const MERGED = { rent: 400, fun: 35_000 };
const APART = { rent: 400, food: 30_000, fun: 5_000 };

describe("redo of a category merge", () => {
  it("folds the lines written down since, and undoes again", async () => {
    const t = await unmerged();
    const redo = await t.undo(t.unmerge);
    expect(redo.status).toBe(200);
    expect(await t.shown("2027-02")).toEqual(MERGED);
    expect(await t.shown("2026-11")).toEqual({ rent: 100_000, fun: 35_000 });
    expect((await t.undo(redo.id)).status).toBe(200);
    expect(await t.shown("2027-02")).toEqual(APART);
    const again = await t.latest();
    expect((await t.undo(again)).status).toBe(200);
    expect(await t.shown("2027-02")).toEqual(MERGED);
  });

  it.each(["group", "session"])("works through a %s", async (kind) => {
    const t = await unmerged();
    expect(await t.together(kind, [t.unmerge])).toBe("done");
    expect(await t.shown("2027-02")).toEqual(MERGED);
  });

  it.each([
    ["another category", "rent", 400],
    ["the merged category", "food", 700],
  ] as const)("works in a group with a later edit of %s", async (_, category, cents) => {
    const t = await setup();
    await t.store.mergeCategory("food", "fun");
    const back = await t.undo(await t.latest());
    const edit = await t.set(category, cents, "2027-02");
    expect(await t.together("group", [back.id, edit])).toBe("done");
    expect(await t.shown("2027-02")).toEqual({ rent: 100_000, fun: 35_000 });
  });

  it.each([
    ["food", 100, 5_100],
    ["fun", 100, 30_100],
  ] as const)("sums after %s was set in a merged month", async (category, cents, fun) => {
    const t = await unmerged();
    await t.set(category, cents, "2026-11");
    const redo = await t.undo(t.unmerge);
    expect(redo).toMatchObject({ status: 200, skipped: [] });
    expect(await t.shown("2026-11")).toEqual({ rent: 100_000, fun });
    const back = await t.undo(redo.id);
    expect((await t.undo(back.id)).status).toBe(200);
    expect(await t.shown("2026-11")).toEqual({ rent: 100_000, fun });
  });

  it("keeps a line removed since removed", async () => {
    const t = await unmerged();
    await t.set("food", null, "2026-11");
    expect((await t.undo(t.unmerge)).status).toBe(200);
    expect(await t.shown("2026-11")).toEqual({ rent: 100_000, fun: 5_000 });
  });

  it("sums on a second round after the merged category was edited", async () => {
    const t = await unmerged();
    const redo = await t.undo(t.unmerge);
    const back = await t.undo(redo.id);
    await t.set("food", 700, "2027-02");
    expect((await t.undo(back.id)).status).toBe(200);
    expect(await t.shown("2027-02")).toEqual({ rent: 400, fun: 5_700 });
  });

  it("undoes a redo to the stored lines it started from", async () => {
    const t = await unmerged();
    await t.set("fun", null, "2027-02");
    const before = await dump(t.db, ["budget_lines"]);
    const redo = await t.undo(t.unmerge);
    expect((await t.undo(redo.id)).status).toBe(200);
    expect(await dump(t.db, ["budget_lines"])).toEqual(before);
  });

  it("adds an amount set since into the target", async () => {
    const t = await unmerged();
    await t.set("food", 700, "2027-02");
    expect((await t.undo(t.unmerge)).status).toBe(200);
    expect(await t.shown("2027-02")).toEqual({ rent: 400, fun: 5_700 });
  });

  it("folds only the last of two chained merges", async () => {
    const t = await setup();
    await t.store.mergeCategory("food", "fun");
    await t.store.mergeCategory("fun", "rent");
    const back = await t.undo(await t.latest());
    await t.set("rent", 400, "2027-02");
    expect((await t.undo(back.id)).status).toBe(200);
    expect(await t.shown("2027-02")).toEqual({ rent: 35_400 });
  });
});

const budget = (rows: ChangeRow[]) =>
  rows
    .filter((r) => r.entity === "budget_line")
    .map(({ entityId, field, before, after }) => JSON.stringify([entityId, field, before, after]))
    .sort();

describe("preview of a redone merge", () => {
  it.each(["change", "group", "session"])("shows what the %s redo writes", async (kind) => {
    for (const edited of ["food", "fun"] as const) {
      const t = await unmerged();
      await t.set(edited, 100, "2026-11");
      if (kind === "session") await t.db.prepare("UPDATE change_batches SET session_id = id").run();
      const redo = (dryRun: boolean) =>
        kind === "change"
          ? t.store.undoChange(t.unmerge, dryRun)
          : kind === "group"
            ? t.store.undoGroup([t.unmerge], dryRun)
            : t.store.undoSession(t.unmerge, { dryRun });
      const preview = await redo(true);
      const done = await redo(false);
      if (preview.kind !== "preview" || done.kind !== "done") throw new Error(done.kind);
      const written = "batch" in done ? done.batch.rows : done.batches.flatMap((b) => b.rows);
      expect(budget(preview.rows)).toEqual(budget(written));
      expect(budget(preview.rows)).not.toEqual([]);
    }
  });
});

describe("an edit to a merged line while the redo writes", () => {
  it.each(["food", "fun"] as const)("stops the redo and keeps the %s edit", async (edited) => {
    for (const kind of ["change", "group", "session"]) {
      const t = await unmerged();
      if (kind === "session") await t.db.prepare("UPDATE change_batches SET session_id = id").run();
      const store = d1Ledger(racing(t.db, () => t.set(edited, 900, "2026-11")));
      const outcome =
        kind === "change"
          ? await store.undoChange(t.unmerge, false)
          : kind === "group"
            ? await store.undoGroup([t.unmerge])
            : await store.undoSession(t.unmerge);
      expect(outcome).toMatchObject({ kind: "stale", raced: true });
      expect((await t.shown("2026-11"))[edited]).toBe(900);
    }
  });
});
