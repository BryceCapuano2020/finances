import type { Category, ChangeBatch } from "@finances/core";
import { describe, expect, it } from "vitest";
import { demoChanges } from "./../fixtureChanges.ts";
import {
  actorView,
  batchSummary,
  demoUndo,
  fieldLabel,
  groupBatchesByDay,
  markUndone,
  nameLookup,
  rowView,
  timeLabel,
} from "./activity.ts";

process.env.TZ = "UTC";

const categories = [{ id: "groceries", name: "Groceries" }] as Category[];
const nameOf = nameLookup(categories);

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
    const row = demoChanges()[6]?.rows[0];
    if (!row) throw new Error("missing row");
    const view = rowView(row, nameOf, 0);
    expect([view.field, view.before, view.after, view.date]).toEqual([
      "Planned",
      "$400.00",
      "$450.00",
      "Dec 2030",
    ]);
  });

  it("shows 12-hour times", () => {
    expect(timeLabel("2030-12-10T23:41:00Z")).toBe("11:41 PM");
    expect(timeLabel("2030-12-10T00:05:00Z")).toBe("12:05 AM");
    expect(timeLabel("2030-12-10T12:00:00Z")).toBe("12:00 PM");
  });

  it("labels fields", () => {
    expect(fieldLabel("target_cents")).toBe("Target");
    expect(fieldLabel("criteria_json")).toBe("Match");
    expect(fieldLabel("sinking_funds_json")).toBe("Sinking funds");
  });

  it("groups consecutive batches by day", () => {
    const groups = groupBatchesByDay(demoChanges());
    expect(groups.map((g) => g.batches.length)).toEqual([3, 4]);
  });

  it("prefixes undo batches and reverses their rows", () => {
    const [first] = demoChanges();
    if (!first) throw new Error("missing batch");
    const made = demoUndo(first, "u1", "2030-12-10T08:00:00Z");
    expect(batchSummary(made, nameOf)).toMatchObject({ what: "Undo Cafe Verde" });
    expect(made.rows[0]).toMatchObject({ before: "restaurants", after: "groceries" });
  });

  it("marks only the undone batch", () => {
    const marked: ChangeBatch[] = markUndone(demoChanges(), "c1", "u1");
    expect(marked.filter((b) => b.undoneBy === "u1").map((b) => b.id)).toEqual(["c1"]);
  });
});
