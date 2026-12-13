import type { Goal } from "@finances/core";
import { describe, expect, it } from "vitest";
import { goalChanged } from "./changed.ts";

const goal: Goal = {
  id: "g1",
  name: "Trip",
  targetCents: 100_000,
  currentCents: 0,
  monthlyPlannedCents: 5_000,
  accountIds: ["a", "b"],
  targetMonth: "2031-06",
};

describe("goalChanged", () => {
  it("ignores order, spacing and missing optional fields", () => {
    expect(goalChanged(goal, { ...goal, name: " Trip ", accountIds: ["b", "a"] })).toBe(false);
    const { accountIds, targetMonth, ...bare } = goal;
    expect(goalChanged(bare, { ...bare, accountIds: [], targetMonth: "" })).toBe(false);
  });

  it("sees an edit to any field", () => {
    expect(goalChanged(goal, { ...goal, name: "Trips" })).toBe(true);
    expect(goalChanged(goal, { ...goal, targetCents: 1 })).toBe(true);
    expect(goalChanged(goal, { ...goal, accountIds: ["a"] })).toBe(true);
    expect(goalChanged(goal, { ...goal, targetMonth: "2031-07" })).toBe(true);
  });
});
