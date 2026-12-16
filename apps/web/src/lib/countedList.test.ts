import { type Category, calendarMonth } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  breakdownHref,
  countedAmounts,
  countedRows,
  dayShown,
  daySpent,
  spentOf,
} from "./countedList.ts";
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
    const spent = daySpent(snapshot(list), list);
    expect(spent.get("2030-12-05")).toBe(2500 + 700);
    expect(spent.get("2030-12-06")).toBe(4000 - 500);
    expect(spent.get("2030-12-09")).toBeUndefined();
  });
  it("matches the calendar cell for every day", () => {
    const s = snapshot(list);
    const spent = daySpent(s, list);
    for (const day of calendarMonth(coreSnapshot(s), "2030-12", "2030-12-20")) {
      if (day.inMonth) expect(spent.get(day.date) ?? 0).toBe(day.spentCents);
    }
  });
  it("totals only the rows that are shown", () => {
    const shown = list.filter((t) => t.id === "Corner Market");
    const spent = daySpent(snapshot(list), shown);
    expect(spent.get("2030-12-06")).toBe(4000);
    expect(spent.get("2030-12-05")).toBeUndefined();
  });
  it("leaves a day out when only income is shown", () => {
    const shown = list.filter((t) => t.id === "Payroll");
    expect(daySpent(snapshot(list), shown).size).toBe(0);
  });
});

describe("dayShown", () => {
  const day = "2030-12-07";
  const rows = [
    tx("Cafe A", { amountCents: -1040, date: day }),
    tx("Cafe B", { amountCents: -1040, date: day }),
    tx("Cafe C", { amountCents: -1040, date: day }),
    tx("Payroll", { amountCents: 300_050, categoryId: "pay", date: day }),
  ];

  it("rounds each counted row once and the day total from its exact sum once (check 8)", () => {
    const shown = dayShown(snapshot(rows), rows);
    expect(shown.totals.get(day)).toBe(3100);
    expect(["Cafe A", "Cafe B", "Cafe C"].map((id) => shown.rows.get(id))).toEqual([
      -1000, -1000, -1000,
    ]);
    expect(shown.rows.has("Payroll")).toBe(false);
  });

  it("rounds half a dollar of spending up, like the calendar cell", () => {
    const half = [tx("Cafe", { amountCents: -1250, date: day })];
    expect(dayShown(snapshot(half), half).totals.get(day)).toBe(1300);
  });

  it("matches daySpent within a dollar on every day", () => {
    const s = snapshot(list);
    const shown = dayShown(s, list);
    for (const [date, cents] of daySpent(s, list))
      expect(Math.abs((shown.totals.get(date) ?? 0) - cents)).toBeLessThan(100);
  });

  it("rounds a netted charge by its counted part and marks it partial", () => {
    const charge = tx("Gear Depot", { amountCents: -10_040 });
    const payback = tx("Friend", { amountCents: 4_500, categoryId: null });
    const coffee = tx("Cafe", { amountCents: -360 });
    const s = {
      ...snapshot([charge, payback, coffee]),
      paybackLinks: [{ id: "l1", chargeId: charge.id, paybackId: payback.id, confirmed: true }],
    } as Snapshot;
    const shown = dayShown(s, [charge, payback, coffee]);
    expect(shown.partial).toEqual(new Set(["Gear Depot"]));
    expect(shown.rows.get("Gear Depot")).toBe(-5_500);
    expect(shown.rows.get("Cafe")).toBe(-400);
    expect(shown.totals.get("2030-12-05")).toBe(5_900);
  });
});

describe("countedAmounts", () => {
  it("nets a confirmed payback against its charge", () => {
    const charge = tx("Gear Depot", { amountCents: -10000 });
    const payback = tx("Friend", { amountCents: 4500, categoryId: null });
    const s = {
      ...snapshot([charge, payback]),
      paybackLinks: [{ id: "l1", chargeId: charge.id, paybackId: payback.id, confirmed: true }],
    } as Snapshot;
    const amounts = countedAmounts(s, ["2030-12"]);
    expect(spentOf([charge], amounts)).toBe(5500);
    expect(spentOf([charge])).toBe(10000);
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
    expect(spentOf(rows, countedAmounts(s, ["2030-12"]))).toBe(2500 + 4000 - 500 + 700);
  });
});

describe("breakdownHref", () => {
  it("opens transactions for the category and month", () => {
    expect(breakdownHref("2030-12", "food")).toBe(
      "#/spending/transactions?cat=food&counted=2030-12",
    );
  });
});

describe("net of a confirmed payback", () => {
  it("sums the net cost of a charge with a confirmed payback, like the breakdown", () => {
    const s = {
      ...snapshot([
        tx("Gear", { amountCents: -12000 }),
        tx("Friend", { amountCents: 4500, date: "2030-12-06" }),
      ]),
      paybackLinks: [{ id: "l", chargeId: "Gear", paybackId: "Friend", confirmed: true }],
    } as Snapshot;
    const rows = countedRows(s, "2030-12");
    expect(spentOf(rows)).toBe(12000);
    expect(spentOf(rows, countedAmounts(s, ["2030-12"]))).toBe(7500);
  });
});

describe("split rows", () => {
  it("count each line and show under the original row", () => {
    const split = tx("s", {
      amountCents: -10_000,
      splits: [
        { categoryId: "food", amountCents: -7_000 },
        { categoryId: "pay", amountCents: -3_000 },
      ],
    });
    const snap = snapshot([split]);
    expect(countedAmounts(snap, ["2030-12"]).get("s")).toBe(-7_000);
    expect(countedAmounts(snap, ["2030-12"]).get("s#0")).toBe(-7_000);
    expect(countedRows(snap, "2030-12").map((t) => t.id)).toEqual(["s"]);
  });
});

describe("countedAmounts", () => {
  it("gives the same amounts for a repeated call and follows a changed snapshot", () => {
    const s = snapshot(list);
    expect(countedAmounts(s, ["2030-12"])).toEqual(countedAmounts(s, ["2030-12"]));
    const without = snapshot(list.filter((t) => t.id !== "Corner Cafe"));
    expect(countedAmounts(without, ["2030-12"]).has("Corner Cafe")).toBe(false);
    expect(countedAmounts(s, ["2030-12"]).has("Corner Cafe")).toBe(true);
  });
});
