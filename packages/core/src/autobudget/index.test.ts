import { describe, expect, it } from "vitest";
import { line } from "../insights/testkit.ts";
import { plannedTotalCents, suggestBudget } from "./index.ts";

const planned = (lines: { plannedCents: number }[]) => lines.map((l) => l.plannedCents);

describe("suggestBudget", () => {
  it("rounds each suggestion to whole dollars", () => {
    const suggested = [
      line({ categoryId: "a", plannedCents: 12_345 }),
      line({ categoryId: "b", plannedCents: 12_350 }),
    ];
    expect(planned(suggestBudget([], suggested))).toEqual([12_300, 12_400]);
  });

  it("leaves out a category the owner already typed", () => {
    const typed = [line({ categoryId: "rent", plannedCents: 100_000 })];
    const suggested = [
      line({ categoryId: "rent", plannedCents: 150_000 }),
      line({ categoryId: "food", plannedCents: 40_000 }),
    ];
    expect(suggestBudget(typed, suggested).map((l) => l.categoryId)).toEqual(["food"]);
  });

  it("leaves out a typed line even when its plan is zero", () => {
    const typed = [line({ categoryId: "food", plannedCents: 0 })];
    const suggested = [line({ categoryId: "food", plannedCents: 40_000 })];
    expect(suggestBudget(typed, suggested)).toEqual([]);
  });
});

describe("plannedTotalCents", () => {
  it("adds typed and draft lines", () => {
    const typed = [line({ categoryId: "rent", plannedCents: 100_000 })];
    const draft = [
      line({ categoryId: "food", plannedCents: 12_300 }),
      line({ categoryId: "fun", plannedCents: 5_000 }),
    ];
    expect(plannedTotalCents(typed, draft)).toBe(117_300);
  });

  it("is zero with no lines", () => {
    expect(plannedTotalCents([], [])).toBe(0);
  });
});
