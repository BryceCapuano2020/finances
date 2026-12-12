import type { BudgetSettings } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  driftLabel,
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

describe("driftLabel", () => {
  it("reads above, below and usual", () => {
    expect(driftLabel(0.24)).toBe("24% above usual");
    expect(driftLabel(-0.1)).toBe("10% below usual");
    expect(driftLabel(0.004)).toBe("Usual");
    expect(driftLabel(null)).toBe("");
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
