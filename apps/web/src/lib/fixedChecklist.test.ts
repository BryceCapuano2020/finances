import {
  type Account,
  billsLeftCents,
  type Category,
  countedSpending,
  type RecurringStream,
  type Snapshot,
  type Transaction,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { billRows, billStatus, type ChecklistRow } from "./fixedChecklist.ts";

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
  const planned = (categoryId: string, plannedCents: number) => ({
    month: "2030-12",
    categoryId,
    plannedCents,
    rolloverCents: 0,
  });
  const withPlan: Snapshot = {
    ...snapshot,
    budget: [planned("rent", 200000), planned("gym", 18000), planned("food", 40000)],
  };
  const spending = (s: Snapshot) => countedSpending(s, "2030-12", true);
  const rowsOf = (s: Snapshot, off: string[] = [], showAll = false) =>
    billRows(s, "2030-12", "2030-12-10", off, spending(s), showAll);

  it("keeps the due date of a bill whose payment moved to another category", () => {
    const moved: Snapshot = {
      ...withPlan,
      transactions: withPlan.transactions.map((t) =>
        t.id === "r" ? { ...t, categoryId: "food" } : t,
      ),
      recurring: [
        ...withPlan.recurring,
        { ...stream("Landlord", "rent", "2031-01-01", 200000), lastDate: "2030-12-01" },
      ],
    };
    const rows = rowsOf(moved);
    expect(rows.find((r) => r.id === "rent")?.date).toBe("2030-12-01");
    expect(rows[0]?.id).toBe("rent");
  });

  it("equals Bills left in total, with a due non monthly bill listed", () => {
    const rows = rowsOf(withPlan);
    const left = rows.reduce((n, r) => n + r.unpaidCents, 0);
    expect(left).toBe(billsLeftCents(withPlan, "2030-12", "2030-12-10"));
    expect(left).toBe(17500);
  });

  it("lists every planned fixed category with its plan, spent and the amount still due", () => {
    expect(
      rowsOf(withPlan).map((r) => [r.name, r.plannedCents, r.spentCents, r.unpaidCents]),
    ).toEqual([
      ["rent", 200000, 200000, 0],
      ["gym", 18000, 13000, 5500],
      ["insurance", 57000, 45000, 12000],
    ]);
  });

  it("lists a planned category that has no recurring stream", () => {
    const noStream = { ...withPlan, recurring: [] };
    expect(rowsOf(noStream).map((r) => r.name)).toContain("gym");
  });

  it("keeps a bill planned at $0 and still lists it as a bill", () => {
    const zero = { ...withPlan, budget: [planned("rent", 200000), planned("gym", 0)] };
    expect(rowsOf(zero).map((r) => [r.name, r.plannedCents, r.unpaidCents])).toEqual([
      ["rent", 200000, 0],
      ["gym", 0, 5500],
      ["insurance", 57000, 12000],
    ]);
  });

  it("shows no due date for a bill with no stream and no payment", () => {
    const none = { ...withPlan, recurring: [], transactions: [] };
    expect(rowsOf(none).map((r) => r.date)).toEqual([null, null]);
  });

  it("lists a closed month's rent as the charge, not the refund that netted it", () => {
    const closed = {
      ...snapshot,
      transactions: [
        charge("old", "rent", "2030-11-01", 200000),
        charge("back", "rent", "2030-11-12", -150000),
      ],
    };
    const s = countedSpending(closed, "2030-11", true);
    const rows = billRows(closed, "2030-11", "2030-12-10", [], s, false);
    expect(rows.map((r) => [r.name, r.date, r.plannedCents, r.unpaidCents])).toEqual([
      ["rent", "2030-11-01", 200000, 0],
    ]);
  });

  it("lists a closed month's paid bills with no plan as paid", () => {
    const closed = {
      ...snapshot,
      transactions: [charge("old", "rent", "2030-11-02", 200000)],
    };
    const s = countedSpending(closed, "2030-11", true);
    const rows = billRows(closed, "2030-11", "2030-12-10", [], s, false);
    expect(rows.map((r) => [r.name, r.plannedCents, r.unpaidCents])).toEqual([["rent", 200000, 0]]);
  });

  it("leaves out turned off categories and unplanned ones until asked", () => {
    expect(rowsOf(withPlan, ["rent"]).map((r) => r.name)).toEqual(["gym", "insurance"]);
    expect(rowsOf({ ...withPlan, budget: [planned("rent", 200000)] }).map((r) => r.name)).toEqual([
      "rent",
      "insurance",
    ]);
    const empty = { ...snapshot, budget: [] };
    expect(rowsOf(empty, [], true).map((r) => r.name)).toEqual(["rent", "gym", "insurance"]);
  });
});

describe("month-end rent with split payments and a stale stream", () => {
  const rentCharge = (id: string, date: string, cents: number) => charge(id, "rent", date, cents);
  const history = [
    rentCharge("a", "2030-06-30", 120000),
    rentCharge("b", "2030-07-31", 60000),
    rentCharge("c", "2030-07-31", 60000),
    rentCharge("d", "2030-08-31", 120000),
    rentCharge("e", "2030-09-30", 120000),
    rentCharge("f", "2030-10-31", 120000),
    rentCharge("fee", "2030-10-12", 1500),
    rentCharge("g", "2030-11-30", 120000),
  ];
  const stale: RecurringStream = {
    ...stream("Old Landlord", "rent", "2030-03-31", 90000),
    lastDate: "2030-02-28",
  };
  const planned = { month: "2030-12", categoryId: "rent", plannedCents: 120000, rolloverCents: 0 };
  const month: Snapshot = {
    ...snapshot,
    transactions: history,
    recurring: [stale],
    budget: [planned],
  };
  const rowOn = (s: Snapshot, today: string): ChecklistRow => {
    const rows = billRows(s, "2030-12", today, [], countedSpending(s, "2030-12", true), false);
    return rows[0] ?? ({} as ChecklistRow);
  };

  it("lists the bill with its due date and the amount left", () => {
    const row = rowOn(month, "2030-12-14");
    expect(row).toMatchObject({ date: "2030-12-31", unpaidCents: 120000, spentCents: 0 });
    expect(billStatus(row, "2030-12-14")).toBeNull();
  });

  it("marks an unpaid bill late once its due date has passed", () => {
    const row = rowOn(month, "2030-12-14");
    expect(billStatus(row, "2031-01-02")).toBe("late");
    expect(billStatus(row, "2030-12-31")).toBeNull();
  });

  it("shows paid only once this month's payment posted", () => {
    const paid = { ...month, transactions: [...history, rentCharge("h", "2030-12-31", 120000)] };
    expect(billStatus(rowOn(paid, "2030-12-31"), "2030-12-31")).toBe("paid");
  });

  it("shows nothing for a planned bill with no schedule and no payment", () => {
    const none = { ...month, transactions: [], recurring: [] };
    expect(billStatus(rowOn(none, "2030-12-14"), "2030-12-14")).toBeNull();
  });
});
