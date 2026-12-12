import type { BudgetSettings } from "@finances/core";
import { describe, expect, it } from "vitest";
import { removeFund, toggleOff, upsertFund } from "./budgetView.ts";

const settings: BudgetSettings = {
  savingsTargetCents: 100000,
  cappedCategoryIds: ["a"],
  offCategoryIds: [],
  sinkingFunds: [{ categoryId: "ins", targetCents: 90000, dueDate: "2031-03-15" }],
};

describe("settings edits", () => {
  it("turns a category off and on again without touching the rest", () => {
    const off = toggleOff(settings, "food");
    expect(off).toEqual({ ...settings, offCategoryIds: ["food"] });
    expect(toggleOff(off, "food").offCategoryIds).toEqual([]);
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
