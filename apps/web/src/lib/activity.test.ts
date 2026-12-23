import {
  activityEntries,
  type Category,
  type ChangeBatch,
  type ChangeRow,
  type Tag,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { demoChanges } from "./../fixtureChanges.ts";
import {
  actorView,
  applyGroupUndo,
  applyUndo,
  batchSummary,
  demoUndo,
  detailViews,
  entriesByDay,
  groupSummary,
  groupUndoBatch,
  markUndone,
  nameLookup,
  shownBatches,
  timeLabel,
  undoRefusal,
} from "./activity.ts";

process.env.TZ = "UTC";

const categories = [{ id: "groceries", name: "Groceries" }] as Category[];
const tags = [{ id: "manual:t9", name: "trip" }] as Tag[];
const nameOf = nameLookup(categories, tags);

describe("activity", () => {
  it("names actors", () => {
    expect(actorView({ kind: "user" }).name).toBe("You");
    expect(actorView({ kind: "sync", source: "plaid" }).name).toBe("Plaid sync");
    expect(actorView({ kind: "agent", clientId: "a", name: "Claude" }).name).toBe("Claude");
  });

  it("maps ids, flags and cents to words and money", () => {
    expect(nameOf("category_id", "groceries")).toBe("Groceries");
    expect(nameOf("category_id", null)).toBe("Uncategorized");
    expect(nameOf("reviewed", 1)).toBe("Yes");
    expect(nameOf("reviewed", 0)).toBe("No");
    const row = demoChanges().find((b) => b.id === "c7")?.rows[0];
    if (!row) throw new Error("missing row");
    const [view] = detailViews([row], nameOf);
    expect([view?.field, view?.before, view?.after, view?.date]).toEqual([
      "Planned",
      "$400",
      "$450",
      "Dec 2026",
    ]);
  });

  it("names tags and hides ids of deleted categories and tags", () => {
    const row = (
      field: string,
      before: ChangeRow["before"],
      after: ChangeRow["after"],
    ): ChangeRow => ({
      entity: "transaction",
      entityId: "t1",
      field,
      before,
      after,
      label: "Corner Market",
    });
    const [tagView] = detailViews([row("tag_ids", [], ["manual:t9", "manual:gone"])], nameOf);
    expect(tagView?.after).toBe("trip, Deleted tag");
    const [gone] = detailViews([row("category_id", "cat_7f3c9a1e-deleted", "groceries")], nameOf);
    expect([gone?.before, gone?.after]).toEqual(["Deleted category", "Groceries"]);
  });

  it("lists only fields the user changed on a first edit", () => {
    const rows: ChangeRow[] = [
      { entity: "transaction", entityId: "t1", field: "transaction_id", before: null, after: "t1" },
      { entity: "transaction", entityId: "t1", field: "category_override", before: null, after: 0 },
      { entity: "transaction", entityId: "t1", field: "notes", before: null, after: "shop" },
    ];
    expect(detailViews(rows, nameOf).map((v) => v.field)).toEqual(["Notes"]);
  });

  it("shows 12-hour times", () => {
    expect(timeLabel("2026-12-10T23:41:00Z")).toBe("11:41 PM");
    expect(timeLabel("2026-12-10T00:05:00Z")).toBe("12:05 AM");
    expect(timeLabel("2026-12-10T12:00:00Z")).toBe("12:00 PM");
  });

  it("groups consecutive batches by day", () => {
    const days = entriesByDay(activityEntries(demoChanges()));
    expect(days.map((d) => d.entries.length)).toEqual([8, 5]);
  });

  it("prefixes undo batches and reverses their rows", () => {
    const [first] = demoChanges();
    if (!first) throw new Error("missing batch");
    const { batch: made } = demoUndo(first, "u1", "2026-12-10T08:00:00Z");
    expect(batchSummary(made, nameOf)).toMatchObject({ what: "Undo Cafe Verde" });
    expect(made.rows[0]).toMatchObject({ before: "restaurants", after: "groceries" });
  });

  it("words the undo of a deletion as a restore", () => {
    const restore = demoChanges().find((b) => b.id === "c5");
    if (!restore) throw new Error("missing batch");
    expect(batchSummary(restore, nameOf)).toEqual({
      what: "Rule Gym Row",
      field: null,
      from: null,
      to: "Restored",
    });
  });

  it("marks only the undone batch", () => {
    const marked: ChangeBatch[] = markUndone(demoChanges(), "c1", "u1");
    expect(marked.filter((b) => b.undoneBy === "u1").map((b) => b.id)).toEqual(["c1"]);
  });

  it("groups adjacent batches of one agent session", () => {
    const entries = activityEntries(demoChanges());
    const session = entries.find((e) => e.kind === "session");
    expect(session).toMatchObject({ sessionId: "s1" });
    expect(session?.kind === "session" ? session.batches.map((b) => b.id) : []).toEqual([
      "c8",
      "c9",
    ]);
    expect(entries.filter((e) => e.kind === "batch")).toHaveLength(7);
  });

  it("splits rows changed since into skipped", () => {
    const stale = demoChanges().find((b) => b.id === "c9");
    if (!stale) throw new Error("missing batch");
    const { batch, skipped } = demoUndo(stale, "u2", "2026-12-10T08:00:00Z", (r) =>
      r.entityId.startsWith("moved"),
    );
    expect(skipped).toHaveLength(1);
    expect(batch.rows).toHaveLength(stale.rows.length - 1);
  });

  it("puts undo batches on top and marks the originals", () => {
    const [first, second] = demoChanges();
    if (!first || !second) throw new Error("missing batches");
    const a = demoUndo(first, "u1", "2026-12-10T08:00:00Z").batch;
    const b = demoUndo(second, "u2", "2026-12-10T08:01:00Z").batch;
    const next = applyUndo(demoChanges(), { batches: [a, b], skipped: [] });
    expect(next.slice(0, 2).map((x) => x.id)).toEqual(["u2", "u1"]);
    expect(next.filter((x) => x.undoneBy).map((x) => x.id)).toEqual(["c1", "c2", "c6"]);
  });

  it("groups five setting toggles into one entry that undoes to the first value", () => {
    const entries = activityEntries(demoChanges().filter((b) => b.id.startsWith("w")));
    expect(entries.map((e) => e.kind)).toEqual(["group"]);
    const group = entries[0]?.kind === "group" ? entries[0].group : null;
    if (!group) throw new Error("missing group");
    expect(groupSummary(group, nameOf)).toEqual({
      what: "Setting Whole dollars",
      field: null,
      from: "No",
      to: "Yes",
    });
    const made = groupUndoBatch(group, "u1", "2026-12-10T08:00:00Z");
    expect(made.rows).toEqual([expect.objectContaining({ before: "true", after: "false" })]);
    const next = applyGroupUndo(
      demoChanges(),
      group.batches.map((b) => b.id),
      made,
    );
    expect(next.filter((b) => b.undoneBy === "u1")).toHaveLength(5);
  });

  it("shows an undone change once, marked undone, with no second entry for its undo", () => {
    const all = demoChanges();
    const cafe = all.find((b) => b.id === "c1");
    if (!cafe) throw new Error("missing c1");
    const made = demoUndo(cafe, "u1", "2026-12-10T15:30:00Z").batch;
    const shown = shownBatches(applyUndo(all, { batches: [made], skipped: [] }));
    const entries = shown.filter((b) => b.rows.some((r) => r.label === "Cafe Verde"));
    expect(entries.map((b) => b.id)).toEqual(["c1"]);
    expect(entries[0]?.undoneBy).toBe("u1");
    expect(shown.some((b) => b.id === "c5")).toBe(false);
    expect(shown.find((b) => b.id === "c6")?.undoneBy).toBe("c5");
  });

  it("keeps an undo whose change is not in the list", () => {
    const made = {
      id: "u1",
      at: "2026-12-10T15:30:00Z",
      actor: { kind: "user" },
      undoes: "gone",
      rows: [],
    };
    expect(shownBatches([made as ChangeBatch])).toHaveLength(1);
  });

  it("shows link rows by label and state, never the raw id", () => {
    const on = { confirmed: 1, dismissed: 0 };
    const link = (id: string, label: string | undefined, before: unknown, after: unknown) =>
      ({
        entity: "payback_link",
        entityId: `payback_link:manual:${id}`,
        field: "*",
        before,
        after,
        ...(label ? { label } : {}),
      }) as ChangeRow;
    const views = detailViews(
      [link("p0", "Bistro ← Alex Lee", on, null), link("p1", undefined, null, on)],
      nameOf,
    );
    expect(views.map((v) => [v.item, v.field])).toEqual([
      ["Bistro ← Alex Lee", "Unlinked"],
      ["Payback", "Linked"],
    ]);
  });
});

describe("undoRefusal", () => {
  it.each([
    ["change was already undone", "Already undone"],
    ["This cannot be undone on its own", "This cannot be undone on its own. Nothing was undone."],
    ["a row changed while this write ran", "That item changed since. Nothing was undone."],
    ["a later change edited the same fields", "That item changed since. Nothing was undone."],
  ])("words %s", (message, shown) => expect(undoRefusal(message)).toBe(shown));
});
