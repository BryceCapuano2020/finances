import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../lib/merchant.ts";
import { mergeCategoryInto } from "./merge.ts";

const base = (): Snapshot =>
  ({
    asOf: "2030-12-01",
    accounts: [],
    categories: [
      { id: "a", name: "Supermarket" },
      { id: "b", name: "Groceries" },
    ],
    transactions: [
      { id: "t1", categoryId: "a" },
      { id: "t2", categoryId: "b" },
      { id: "t3", categoryId: null },
    ],
    budget: [
      { month: "2030-12", categoryId: "a", plannedCents: 100, rolloverCents: 5 },
      { month: "2030-12", categoryId: "b", plannedCents: 200, rolloverCents: 0 },
      { month: "2031-01", categoryId: "a", plannedCents: 50, rolloverCents: 0 },
    ],
    recurring: [{ id: "r", categoryId: "a" }],
    rules: [{ id: "u", criteria: {}, actions: { setCategoryId: "a", paybackCategoryId: "b" } }],
    holdings: [],
    budgetSettings: {
      savingsTargetCents: 0,
      offCategoryIds: ["a", "b"],
      sinkingFunds: [{ categoryId: "a", targetCents: 1, dueDate: "2031-01-01" }],
    },
  }) as unknown as Snapshot;

describe("mergeCategoryInto", () => {
  const merged = mergeCategoryInto(base(), "a", "b");

  it("removes the source and moves transactions and recurring streams", () => {
    expect(merged.categories.map((c) => c.id)).toEqual(["b"]);
    expect(merged.transactions.map((t) => t.categoryId)).toEqual(["b", "b", null]);
    expect(merged.recurring[0]?.categoryId).toBe("b");
  });

  it("moves split lines too", () => {
    const s = base();
    s.transactions[0] = {
      ...s.transactions[0],
      splits: [
        { categoryId: "a", amountCents: -414 },
        { categoryId: "x", amountCents: -200 },
      ],
    } as never;
    const out = mergeCategoryInto(s, "a", "b");
    expect(out.transactions[0]?.splits?.map((l) => l.categoryId)).toEqual(["b", "x"]);
  });

  it("adds budget lines for the same month and moves the rest", () => {
    expect(
      merged.budget.map((l) => [l.month, l.categoryId, l.plannedCents, l.rolloverCents]),
    ).toEqual([
      ["2030-12", "b", 300, 5],
      ["2031-01", "b", 50, 0],
    ]);
  });

  it("rewrites rules and budget settings", () => {
    expect(merged.rules[0]?.actions).toEqual({ setCategoryId: "b", paybackCategoryId: "b" });
    expect(merged.budgetSettings?.offCategoryIds).toEqual(["b"]);
    expect(merged.budgetSettings?.sinkingFunds[0]?.categoryId).toBe("b");
  });
});
