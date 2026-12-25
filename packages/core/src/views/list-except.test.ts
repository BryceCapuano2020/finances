import { describe, expect, it } from "vitest";
import type { Category, Transaction, TransactionQuery } from "../domain.ts";
import { filterTransactions, wantedCategoryIds } from "./list-filter.ts";

const categories = [
  { id: "dine", name: "Restaurants" },
  { id: "fuel", name: "Fuel" },
  { id: "home", name: "Home" },
] as Category[];

const row = (id: string, extra: Partial<Transaction> = {}) =>
  ({
    id,
    date: "2030-01-10",
    amountCents: -2_500,
    reviewed: true,
    accountId: "a1",
    categoryId: "dine",
    notes: "",
    merchant: "Cafe",
    ...extra,
  }) as Transaction;

const line = (categoryId: string | null) => ({ categoryId, amountCents: -1_250 });

const rows = [
  row("dine", { tagIds: ["trip"] }),
  row("fuel", { categoryId: "fuel", accountId: "a2", merchant: "Pump" }),
  row("bare", { categoryId: null, tagIds: ["trip", "work"] }),
  row("mixed", { splits: [line("dine"), line("fuel")] }),
  row("within", { splits: [line("dine"), line("dine")] }),
];

const ids = (q: TransactionQuery) => filterTransactions(rows, q, categories).map((t) => t.id);

describe("everything except", () => {
  it("drops a category, keeps uncategorized and a split with a part outside", () => {
    expect(ids({ exceptCategoryIds: ["dine"] })).toEqual(["fuel", "bare", "mixed"]);
  });

  it("drops uncategorized only when it is picked", () => {
    expect(ids({ exceptCategoryIds: [""] })).toEqual(["dine", "fuel", "mixed", "within"]);
  });

  it("shows a row only when none of the picked ones applies", () => {
    expect(ids({ exceptCategoryIds: ["dine", "fuel"] })).toEqual(["bare"]);
    expect(ids({ exceptTagIds: ["work"] })).toEqual(["dine", "fuel", "mixed", "within"]);
    expect(ids({ exceptTagIds: ["trip", "work"] })).toEqual(["fuel", "mixed", "within"]);
    expect(ids({ exceptAccountIds: ["a1"] })).toEqual(["fuel"]);
    expect(ids({ exceptMerchants: ["Cafe"] })).toEqual(["fuel"]);
  });

  it("finds only the picked merchants", () => {
    expect(ids({ merchants: ["Pump"] })).toEqual(["fuel"]);
  });

  it("holds both lists to the same part", () => {
    expect(ids({ categoryIds: ["dine"], exceptCategoryIds: ["dine"] })).toEqual([]);
  });

  it("names the categories a total still counts", () => {
    expect(wantedCategoryIds({}, categories)).toBeUndefined();
    expect(wantedCategoryIds({ categoryIds: ["fuel"] }, categories)).toEqual(["fuel"]);
    expect(wantedCategoryIds({ exceptCategoryIds: ["dine"] }, categories)).toEqual([
      "fuel",
      "home",
      "",
    ]);
  });
});
