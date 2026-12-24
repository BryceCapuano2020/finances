import { type Category, countedSpentCents } from "@finances/core";
import { afterEach, describe, expect, it } from "vitest";
import { asMerchant } from "../arch/asMerchant.ts";
import { breakdownHref, countedRows, dayShown } from "./countedList.ts";
import { setShowCents } from "./format.ts";
import { coreSnapshot, type Snapshot, type Transaction } from "./merchant.ts";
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

describe("dayShown", () => {
  afterEach(() => setShowCents(false));
  const day = "2030-12-07";
  const rows = [
    tx("Cafe A", { amountCents: -1040, date: day }),
    tx("Cafe B", { amountCents: -1040, date: day }),
    tx("Cafe C", { amountCents: -1040, date: day }),
    tx("Payroll", { amountCents: 300_050, categoryId: "pay", date: day }),
  ];

  it("shows each row its own rounded amount and the day is their sum (check 8)", () => {
    const shown = dayShown(snapshot(rows), rows);
    expect(shown.totals.get(day)).toBe(3000);
    expect(["Cafe A", "Cafe B", "Cafe C"].map((id) => shown.rows.get(id))).toEqual([
      -1000, -1000, -1000,
    ]);
    expect(shown.rows.has("Payroll")).toBe(false);
  });

  it("rounds half a dollar of spending up, like the calendar cell", () => {
    const half = [tx("Cafe", { amountCents: -1250, date: day })];
    expect(dayShown(snapshot(half), half).totals.get(day)).toBe(1300);
  });

  it("shows exact cents when cents are on", () => {
    setShowCents(true);
    const shown = dayShown(snapshot(rows), rows);
    expect(shown.totals.get(day)).toBe(3120);
    expect(shown.rows.get("Cafe A")).toBe(-1040);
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

describe("countedRows", () => {
  it("keeps only rows that count in the month", () => {
    const ids = countedRows(snapshot(list), "2030-12").map((t) => t.id);
    expect(ids.sort()).toEqual(["Cafe Refund", "Corner Cafe", "Corner Market", "Pending Cafe"]);
  });
  it("sums to the category amount the breakdown shows", () => {
    const s = snapshot(list);
    const rows = filterTransactions(countedRows(s, "2030-12"), { categoryIds: ["food"] }, []);
    const ids = rows.map((t) => t.id);
    expect(countedSpentCents(coreSnapshot(s), ids, "2030-12")).toBe(2500 + 4000 - 500 + 700);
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
    const ids = countedRows(s, "2030-12").map((t) => t.id);
    expect(ids).toEqual(["Gear"]);
    expect(countedSpentCents(coreSnapshot(s), ids, "2030-12")).toBe(7500);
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
    expect(dayShown(snap, [split]).rows.get("s")).toBe(-7_000);
    expect(countedRows(snap, "2030-12").map((t) => t.id)).toEqual(["s"]);
  });
});

describe("countedRows after a change", () => {
  it("follows a changed snapshot", () => {
    const s = snapshot(list);
    const without = snapshot(list.filter((t) => t.id !== "Corner Cafe"));
    expect(countedRows(without, "2030-12").some((t) => t.id === "Corner Cafe")).toBe(false);
    expect(countedRows(s, "2030-12").some((t) => t.id === "Corner Cafe")).toBe(true);
  });
});
