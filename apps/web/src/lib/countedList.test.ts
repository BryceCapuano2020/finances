import { type Category, calendarMonth } from "@finances/core";
import { describe, expect, it } from "vitest";
import { breakdownHref, countedRows, daySpent, spentOf } from "./countedList.ts";
import { asMerchant, coreSnapshot, type Snapshot, type Transaction } from "./merchant.ts";
import { filterTransactions } from "./transactionFilters.ts";

const tx = (id: string, over: Partial<Transaction>): Transaction => ({
  id,
  accountId: "a1",
  date: "2030-12-05",
  amountCents: -1000,
  merchant: asMerchant(id),
  rawDescription: id,
  categoryId: "food",
  notes: "",
  pending: false,
  reviewed: true,
  ...over,
});
const category = (id: string, kind: Category["kind"]): Category =>
  ({ id, name: id, kind, group: id }) as Category;
const snapshot = (transactions: Transaction[]): Snapshot =>
  ({
    asOf: "2030-12-20",
    accounts: [],
    categories: [category("food", "expense"), category("pay", "income")],
    transactions,
    budget: [],
    recurring: [],
    goals: [],
    rules: [],
    holdings: [],
  }) as Snapshot;

const list = [
  tx("Corner Cafe", { amountCents: -2500 }),
  tx("Corner Market", { amountCents: -4000, date: "2030-12-06" }),
  tx("Cafe Refund", { amountCents: 500, date: "2030-12-06" }),
  tx("Held", { amountCents: -900, countAsSpending: false }),
  tx("Payroll", { amountCents: 300000, categoryId: "pay" }),
  tx("Pending Cafe", { amountCents: -700, pending: true }),
  tx("Last Month", { amountCents: -1100, date: "2030-11-28" }),
];

describe("daySpent", () => {
  it("counts spending per day with pending, without income or held rows", () => {
    const spent = daySpent(snapshot(list), ["2030-12-05", "2030-12-06"]);
    expect(spent.get("2030-12-05")).toBe(2500 + 700);
    expect(spent.get("2030-12-06")).toBe(4000 - 500);
    expect(spent.get("2030-12-09")).toBeUndefined();
  });
  it("matches the calendar cell for every day", () => {
    const s = snapshot(list);
    const spent = daySpent(
      s,
      list.map((t) => t.date),
    );
    for (const day of calendarMonth(coreSnapshot(s), "2030-12", "2030-12-20")) {
      if (day.inMonth) expect(spent.get(day.date) ?? 0).toBe(day.spentCents);
    }
  });
});

describe("countedRows", () => {
  it("keeps only rows that count in the month", () => {
    const ids = countedRows(snapshot(list), "2030-12").map((t) => t.id);
    expect(ids.sort()).toEqual(["Cafe Refund", "Corner Cafe", "Corner Market", "Pending Cafe"]);
  });
  it("sums to the category amount the breakdown shows", () => {
    const s = snapshot(list);
    const rows = filterTransactions(countedRows(s, "2030-12"), { categoryIds: ["food"] }, []);
    expect(spentOf(rows)).toBe(2500 + 4000 - 500 + 700);
  });
});

describe("breakdownHref", () => {
  it("opens transactions for the category and month", () => {
    expect(breakdownHref("2030-12", "food")).toBe(
      "#/spending/transactions?cat=food&counted=2030-12",
    );
  });
});
