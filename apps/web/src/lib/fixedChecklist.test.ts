import {
  type Account,
  billsLeftCents,
  billsPaid,
  type Category,
  type RecurringStream,
  type Snapshot,
  type Transaction,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { billRows } from "./fixedChecklist.ts";
import { billSums } from "./planView.ts";

const category = (id: string, variability: Category["variability"]): Category => ({
  id,
  name: id,
  group: "g",
  kind: "expense",
  variability,
  rollover: false,
  emoji: "",
  disabled: false,
});
const charge = (id: string, categoryId: string, date: string, cents: number): Transaction => ({
  id,
  accountId: "a",
  date,
  amountCents: -cents,
  merchant: id,
  rawDescription: id,
  categoryId,
  notes: "",
  pending: false,
  reviewed: true,
});
const stream = (
  id: string,
  categoryId: string,
  nextDate: string,
  cents: number,
): RecurringStream => ({
  id,
  merchant: id,
  cadence: "monthly",
  amountCents: -cents,
  accountId: null,
  categoryId,
  lastDate: null,
  nextDate,
});

const snapshot: Snapshot = {
  asOf: "2030-12-10",
  accounts: [
    {
      id: "a",
      source: "manual",
      externalId: "a",
      name: "a",
      institution: "Bank",
      type: "cash",
      subtype: "checking",
      balanceCents: 0,
      updatedAt: "2030-12-10T00:00:00Z",
    } as Account,
  ],
  categories: [
    category("rent", "fixed"),
    category("gym", "fixed"),
    category("insurance", "non_monthly"),
    category("food", "flexible"),
  ],
  transactions: [
    charge("r", "rent", "2030-12-01", 200000),
    charge("g1", "gym", "2030-12-03", 13000),
    charge("i", "insurance", "2030-12-05", 45000),
    charge("f", "food", "2030-12-06", 9000),
    { ...charge("f-nov", "gym", "2030-11-19", 5500), merchant: "Fiber" },
  ],
  budget: [],
  recurring: [
    stream("Fiber", "gym", "2030-12-19", 5500),
    stream("Cover", "insurance", "2030-12-20", 12000),
    stream("Snacks", "food", "2030-12-22", 1600),
  ],
  goals: [],
  rules: [],
  holdings: [],
};

describe("billRows", () => {
  const rows = billRows(snapshot, "2030-12", "2030-12-10", []);

  it("lists exactly what the spending screen counts as bills", () => {
    const sums = billSums(rows);
    const paid = billsPaid(snapshot, "2030-12", "2030-12-10");
    expect(sums.paidCents).toBe(paid.paidCents);
    expect(sums.totalCents).toBe(paid.totalCents);
    expect(sums.leftCents).toBe(billsLeftCents(snapshot, "2030-12", "2030-12-10"));
  });

  it("links an upcoming bill to its last charge", () => {
    expect(rows.map((r) => [r.name, r.transactionId])).toEqual([
      ["rent", null],
      ["gym", null],
      ["Fiber", "f-nov"],
    ]);
  });

  it("merges a category's charges into one paid row dated by its last charge", () => {
    expect(rows.filter((r) => r.status === "paid").map((r) => [r.name, r.amountCents])).toEqual([
      ["rent", 200000],
      ["gym", 13000],
    ]);
  });

  it("lists fixed categories only, leaves out turned-off ones and gives each a switch", () => {
    const off = billRows(snapshot, "2030-12", "2030-12-10", ["rent"]);
    expect(off.some((r) => r.name === "rent")).toBe(false);
    expect(rows.find((r) => r.name === "rent")?.categoryId).toBe("rent");
    expect(rows.map((r) => r.name).sort()).toEqual(["Fiber", "gym", "rent"]);
    expect(rows.every((r) => r.categoryId !== null)).toBe(true);
  });
});
