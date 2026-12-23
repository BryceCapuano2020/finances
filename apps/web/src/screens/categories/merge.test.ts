import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../lib/merchant.ts";
import { mergeCategoryInto, unmergeCategory } from "./merge.ts";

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

describe("unmergeCategory", () => {
  it("restores the merge but keeps edits made after it", () => {
    const before = base();
    const merged = mergeCategoryInto(before, "a", "b");
    const edited: Snapshot = {
      ...merged,
      transactions: merged.transactions.map((t) =>
        t.id === "t3" ? { ...t, note: "typed later" } : t.id === "t2" ? { ...t, note: "kept" } : t,
      ),
      categories: [
        ...merged.categories,
        { id: "c", name: "New" } as Snapshot["categories"][number],
      ],
    };
    const undone = unmergeCategory(edited, before, "a", "b");
    expect(undone.categories.map((c) => c.id).sort()).toEqual(["a", "b", "c"]);
    expect(undone.transactions.map((t) => [t.id, t.categoryId])).toEqual([
      ["t1", "a"],
      ["t2", "b"],
      ["t3", null],
    ]);
    expect(undone.transactions.map((t) => (t as { note?: string }).note)).toEqual([
      undefined,
      "kept",
      "typed later",
    ]);
    expect(undone.recurring[0]?.categoryId).toBe("a");
    expect(undone.budget.map((l) => [l.month, l.categoryId, l.plannedCents]).sort()).toEqual(
      [
        ["2030-12", "a", 100],
        ["2030-12", "b", 200],
        ["2031-01", "a", 50],
      ].sort(),
    );
    expect(undone.rules[0]?.actions).toEqual({ setCategoryId: "a", paybackCategoryId: "b" });
    expect(undone.budgetSettings?.offCategoryIds.sort()).toEqual(["a", "b"]);
    expect(undone.budgetSettings?.sinkingFunds[0]?.categoryId).toBe("a");
  });

  it("does not move a transaction the user recategorized after the merge", () => {
    const before = base();
    const merged = mergeCategoryInto(before, "a", "b");
    const edited: Snapshot = {
      ...merged,
      transactions: merged.transactions.map((t) => (t.id === "t1" ? { ...t, categoryId: "z" } : t)),
    };
    expect(unmergeCategory(edited, before, "a", "b").transactions[0]?.categoryId).toBe("z");
  });
});

describe("undoing a merge", () => {
  const total = (categoryId: string, cents: number) => ({
    month: "2029-03",
    accountId: "x",
    categoryId,
    cents,
  });
  const older = { before: "2030-01-01", firstDate: "2029-03-02", totals: [total("a", 700)] };
  const before = { ...base(), older } as Snapshot;
  const merged = mergeCategoryInto(before, "a", "b");

  it("restores the older totals", () => {
    expect(unmergeCategory(merged, before, "a", "b").older).toEqual(older);
  });

  it("keeps totals read again since the merge", () => {
    const fresh = { ...older, totals: [total("a", 900)] };
    const read = { ...merged, older: fresh } as Snapshot;
    expect(unmergeCategory(read, before, "a", "b").older).toEqual(fresh);
  });
});
