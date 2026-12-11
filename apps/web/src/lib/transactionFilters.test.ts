import type { Category, Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { filterTransactions, neighborId } from "./transactionFilters.ts";

const tx = (id: string, over: Partial<Transaction>): Transaction => ({
  id,
  accountId: "a1",
  date: "2030-12-01",
  amountCents: -1000,
  merchant: id,
  rawDescription: id,
  categoryId: null,
  notes: "",
  pending: false,
  reviewed: true,
  ...over,
});
const food = { id: "food", name: "Groceries" } as Category;
const list = [
  tx("Corner Market", { categoryId: "food", amountCents: -6418 }),
  tx("Bluebird Coffee", { accountId: "a2", amountCents: -625, reviewed: false }),
  tx("Payroll", { amountCents: 320000, notes: "december" }),
];
const none = { query: "", accountId: "", categoryId: "", onlyReview: false };
const ids = (f: Partial<typeof none>) =>
  filterTransactions(list, { ...none, ...f }, [food]).map((t) => t.id);

describe("filterTransactions", () => {
  it("passes everything with no filters", () => {
    expect(ids({}).length).toBe(3);
  });
  it("searches merchant, notes and category name", () => {
    expect(ids({ query: "bluebird" })).toEqual(["Bluebird Coffee"]);
    expect(ids({ query: "december" })).toEqual(["Payroll"]);
    expect(ids({ query: "grocer" })).toEqual(["Corner Market"]);
  });
  it("searches by amount, sign ignored", () => {
    expect(ids({ query: "64.18" })).toEqual(["Corner Market"]);
    expect(ids({ query: "$3,200" })).toEqual(["Payroll"]);
    expect(ids({ query: "6.25" })).toEqual(["Bluebird Coffee"]);
  });
  it("filters by account, category and review", () => {
    expect(ids({ accountId: "a2" })).toEqual(["Bluebird Coffee"]);
    expect(ids({ categoryId: "food" })).toEqual(["Corner Market"]);
    expect(ids({ categoryId: "none" })).toEqual(["Bluebird Coffee", "Payroll"]);
    expect(ids({ onlyReview: true })).toEqual(["Bluebird Coffee"]);
  });
});

describe("neighborId", () => {
  const order = ["a", "b", "c"];
  it("moves and clamps", () => {
    expect(neighborId(order, "a", 1)).toBe("b");
    expect(neighborId(order, "c", 1)).toBe("c");
    expect(neighborId(order, "a", -1)).toBe("a");
  });
  it("starts at the first or last when nothing is selected", () => {
    expect(neighborId(order, null, 1)).toBe("a");
    expect(neighborId(order, null, -1)).toBe("c");
    expect(neighborId([], null, 1)).toBeNull();
  });
});
