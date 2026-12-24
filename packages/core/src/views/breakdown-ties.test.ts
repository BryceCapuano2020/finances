import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { type BreakdownSlice, breakdownView } from "../budget/hero.ts";
import { category } from "../insights/testkit.ts";
import { categoryGroupsView } from "./category-groups.ts";

const tied = [
  ["z1", "Apples"],
  ["b2", "Books"],
  ["b1", "Books"],
  ["m1", "Candles"],
  ["a1", "Zinc"],
  ["a2", "Other things"],
  ["a3", "Drums"],
] as const;

const snapshotFrom = (order: readonly (readonly [string, string])[]) =>
  ledger({
    asOf: "2030-03-20",
    categories: order.map(([id, name]) => category({ id, name })),
    transactions: order.map(([id]) => spend(`t-${id}`, "2030-03-05", 1050, id)),
  });

const view = (order: readonly (readonly [string, string])[]) =>
  breakdownView(snapshotFrom(order), "2030-03-01", "2030-03-31");

const ids = (slices: BreakdownSlice[]) => slices.map((s) => s.categoryId);

describe("categories with equal spending", () => {
  it.each([
    ["as listed", tied],
    ["reversed", [...tied].reverse()],
  ])("stand by name then id, with Other last, %s", (_, order) => {
    const { slices } = view(order);
    expect(ids(slices)).toEqual(["z1", "b1", "b2", "m1", "a3", null]);
    expect(ids(slices.at(-1)?.inside ?? [])).toEqual(["a2", "a1"]);
  });

  it.each([
    ["as listed", tied],
    ["reversed", [...tied].reverse()],
  ])("head their transactions with the figure of their slice, %s", (_, order) => {
    const snapshot = snapshotFrom(order);
    const { slices } = view(order);
    const each = [...slices.slice(0, -1), ...(slices.at(-1)?.inside ?? [])];
    const groups = categoryGroupsView(snapshot, snapshot.transactions);
    for (const slice of each)
      expect(groups.find((g) => g.categoryId === slice.categoryId)?.cents).toBe(slice.cents);
    expect(groups.filter((g) => g.name === "Books").map((g) => g.categoryId)).toEqual(["b1", "b2"]);
  });
});
