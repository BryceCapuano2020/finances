import type { Category, TransactionQuery } from "@finances/core";
import { describe, expect, it } from "vitest";
import { asMerchant, type Transaction } from "./merchant.ts";
import { filterTransactions, isEmptyQuery, neighborId, queryParams } from "./transactionFilters.ts";

const tx = (id: string, over: Partial<Transaction>): Transaction => ({
  id,
  accountId: "a1",
  date: "2030-12-01",
  amountCents: -1000,
  merchant: asMerchant(id),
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
  tx("Payroll", { amountCents: 320000, notes: "december", tagIds: ["trip"], date: "2030-12-03" }),
];
const ids = (q: TransactionQuery) => filterTransactions(list, q, [food]).map((t) => t.id);

describe("filterTransactions", () => {
  it("passes everything with an empty query", () => {
    expect(ids({}).length).toBe(3);
  });
  it("searches merchant, notes and category name", () => {
    expect(ids({ text: "bluebird" })).toEqual(["Bluebird Coffee"]);
    expect(ids({ text: "december" })).toEqual(["Payroll"]);
    expect(ids({ text: "grocer" })).toEqual(["Corner Market"]);
  });
  it("searches by amount, sign ignored", () => {
    expect(ids({ text: "64.18" })).toEqual(["Corner Market"]);
    expect(ids({ text: "$3,200" })).toEqual(["Payroll"]);
    expect(ids({ text: "6.25" })).toEqual(["Bluebird Coffee"]);
    expect(ids({ text: "-6.25" })).toEqual(["Bluebird Coffee"]);
  });
  it("filters by account, category, tag and review", () => {
    expect(ids({ accountIds: ["a2"] })).toEqual(["Bluebird Coffee"]);
    expect(ids({ categoryIds: ["food"] })).toEqual(["Corner Market"]);
    expect(ids({ tagIds: ["trip"] })).toEqual(["Payroll"]);
    expect(ids({ reviewed: false })).toEqual(["Bluebird Coffee"]);
    expect(ids({ reviewed: true }).length).toBe(2);
  });
  it("filters by amount size and ignores sign", () => {
    expect(ids({ minCents: 100000 })).toEqual(["Payroll"]);
    expect(ids({ minCents: 5000, maxCents: 7000 })).toEqual(["Corner Market"]);
    expect(ids({ maxCents: 700 })).toEqual(["Bluebird Coffee"]);
  });
  it("filters by direction", () => {
    expect(ids({ direction: "in" })).toEqual(["Payroll"]);
    expect(ids({ direction: "out" })).toEqual(["Corner Market", "Bluebird Coffee"]);
    expect(ids({ direction: "in", minCents: 400000 })).toEqual([]);
  });
  it("filters by date range", () => {
    expect(ids({ from: "2030-12-02" })).toEqual(["Payroll"]);
    expect(ids({ to: "2030-12-01" })).toEqual(["Corner Market", "Bluebird Coffee"]);
  });
});

describe("queryParams", () => {
  it("maps the query to the API params and skips empty values", () => {
    const p = queryParams({
      text: "cafe",
      accountIds: ["a", "b"],
      categoryIds: [],
      tagIds: ["t1"],
      minCents: 100,
      maxCents: 2000,
      from: "2030-12-01",
      to: "2030-12-31",
      reviewed: false,
      direction: "in",
    });
    expect(p.get("direction")).toBe("in");
    expect(p.get("text")).toBe("cafe");
    expect(p.getAll("accountId")).toEqual(["a", "b"]);
    expect(p.has("categoryId")).toBe(false);
    expect(p.getAll("tagId")).toEqual(["t1"]);
    expect(p.get("minCents")).toBe("100");
    expect(p.get("maxCents")).toBe("2000");
    expect(p.get("from")).toBe("2030-12-01");
    expect(p.get("to")).toBe("2030-12-31");
    expect(p.get("reviewed")).toBe("false");
  });
  it("is empty for an empty query", () => {
    expect([...queryParams({}).keys()]).toEqual([]);
    expect(isEmptyQuery({})).toBe(true);
    expect(isEmptyQuery({ text: "  " })).toBe(true);
    expect(isEmptyQuery({ text: "x" })).toBe(false);
    expect(isEmptyQuery({ direction: "out" })).toBe(false);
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
