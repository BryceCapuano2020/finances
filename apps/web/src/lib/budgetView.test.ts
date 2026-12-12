import type { BudgetSettings } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  driftMarker,
  MAX_CAPS,
  removeFund,
  toggleCap,
  upsertFund,
  withTarget,
} from "./budgetView.ts";

const settings: BudgetSettings = {
  savingsTargetCents: 100000,
  cappedCategoryIds: ["a"],
  sinkingFunds: [{ categoryId: "ins", targetCents: 90000, dueDate: "2031-03-15" }],
};

describe("driftMarker", () => {
  it("shows a signed dollar marker, or nothing", () => {
    expect(driftMarker(11800)).toBe("+$118");
    expect(driftMarker(-4000)).toBe("\u2212$40");
    expect(driftMarker(null)).toBe("");
  });
});

describe("settings edits", () => {
  it("sets the target without touching the rest", () => {
    expect(withTarget(settings, 250000)).toEqual({ ...settings, savingsTargetCents: 250000 });
  });
  it("toggles caps and stops at the limit", () => {
    expect(toggleCap(settings, "a").cappedCategoryIds).toEqual([]);
    expect(toggleCap(settings, "b").cappedCategoryIds).toEqual(["a", "b"]);
    const full = { ...settings, cappedCategoryIds: ["a", "b", "c"] };
    expect(MAX_CAPS).toBe(3);
    expect(toggleCap(full, "d")).toBe(full);
    expect(toggleCap(full, "b").cappedCategoryIds).toEqual(["a", "c"]);
  });
  it("adds, replaces and removes funds", () => {
    const added = upsertFund(settings, {
      categoryId: "car",
      targetCents: 40000,
      dueDate: "2031-06-01",
    });
    expect(added.sinkingFunds.length).toBe(2);
    const replaced = upsertFund(added, {
      categoryId: "ins",
      targetCents: 120000,
      dueDate: "2031-03-15",
    });
    expect(replaced.sinkingFunds.find((f) => f.categoryId === "ins")?.targetCents).toBe(120000);
    expect(removeFund(replaced, "ins").sinkingFunds.map((f) => f.categoryId)).toEqual(["car"]);
  });
});
