import type { BudgetSettings } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  driftLabel,
  MAX_CAPS,
  removeFund,
  toggleCap,
  upsertFund,
  usualDrift,
  withTarget,
} from "./budgetView.ts";

const settings: BudgetSettings = {
  savingsTargetCents: 100000,
  cappedCategoryIds: ["a"],
  sinkingFunds: [{ categoryId: "ins", targetCents: 90000, dueDate: "2031-03-15" }],
};

describe("driftLabel", () => {
  it("reads above and below, and stays quiet under 10%", () => {
    expect(driftLabel(0.24)).toBe("24% above usual");
    expect(driftLabel(-0.1)).toBe("10% below usual");
    expect(driftLabel(-0.09)).toBe("");
    expect(driftLabel(0.004)).toBe("");
    expect(driftLabel(null)).toBe("");
  });
});

describe("usualDrift", () => {
  const base = {
    today: "2030-12-10",
    month: "2030-12",
    normalCents: 31000,
    spentCents: 0,
    variability: "flexible" as const,
  };
  it("compares flex spending with the usual amount up to today", () => {
    expect(usualDrift({ ...base, spentCents: 5000 })?.toFixed(3)).toBe("-0.500");
    expect(usualDrift({ ...base, spentCents: 15500 })?.toFixed(3)).toBe("0.550");
  });
  it("skips fixed bills until they post, then compares with the full amount", () => {
    expect(usualDrift({ ...base, variability: "fixed", spentCents: 0 })).toBeNull();
    expect(usualDrift({ ...base, variability: "fixed", spentCents: 34100 })?.toFixed(2)).toBe(
      "0.10",
    );
  });
  it("shows nothing for future months", () => {
    expect(usualDrift({ ...base, month: "2031-01", spentCents: 0 })).toBeNull();
  });
  it("keeps the full month drift for past months", () => {
    expect(usualDrift({ ...base, month: "2030-11", spentCents: 15500 })?.toFixed(2)).toBe("-0.50");
  });
  it("has nothing to compare without a usual amount", () => {
    expect(usualDrift({ ...base, normalCents: 0, spentCents: 100 })).toBeNull();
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
