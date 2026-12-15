import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { periodBreakdown } from "../budget/hero.ts";
import { account, category, line, stream, tx } from "../insights/testkit.ts";
import { calendarView } from "./spending.ts";

const rows = [
  tx({ id: "1", amountCents: -250, categoryId: "dining", date: "2026-12-02" }),
  tx({ id: "2", amountCents: -149, categoryId: "dining", date: "2026-12-02" }),
  tx({ id: "3", amountCents: -150, categoryId: "dining", date: "2026-12-02" }),
];

const breakdown = (snapshot: ReturnType<typeof ledger>) =>
  periodBreakdown(snapshot, "2026-12-01", "2026-12-31");

describe("the month breakdown", () => {
  it("rounds each row once and the total from exact cents once", () => {
    const view = breakdown(ledger({ asOf: "2026-12-15", transactions: rows }));
    expect(view.slices.map((s) => s.cents)).toEqual([500]);
    expect(view.totalCents).toBe(500);
  });

  it("nets uncategorized money in against uncategorized spending", () => {
    const view = breakdown(
      ledger({
        asOf: "2026-12-15",
        transactions: [
          tx({ id: "u1", amountCents: -14800, categoryId: null, date: "2026-12-04" }),
          tx({ id: "u2", amountCents: 2000, categoryId: null, date: "2026-12-05" }),
          tx({ id: "u3", amountCents: 3000, categoryId: null, date: "2026-12-06" }),
        ],
      }),
    );
    expect(view.slices.map((s) => [s.name, s.cents])).toEqual([["Uncategorized", 9800]]);
    expect(view.totalCents).toBe(9800);
  });
});

describe("calendarView", () => {
  const snapshot = ledger({
    asOf: "2026-12-15",
    accounts: [account({ id: "a1" })],
    transactions: [
      ...rows,
      tx({ id: "4", amountCents: -4040, categoryId: "dining", date: "2026-12-05" }),
      tx({ id: "5", amountCents: -4040, categoryId: "dining", date: "2026-12-09" }),
      tx({ id: "6", amountCents: 1000, categoryId: null, date: "2026-12-10" }),
      tx({ id: "7", amountCents: -3333, categoryId: null, date: "2026-12-11" }),
    ],
  });

  it("adds the day totals up to the Breakdown total", () => {
    const view = calendarView(snapshot, "2026-12", "2026-12-15");
    const days = view.days.filter((day) => day.inMonth).reduce((t, day) => t + day.spentCents, 0);
    expect(days).toBe(view.totalCents);
    expect(view.totalCents).toBe(breakdown(snapshot).totalCents);
  });

  it("shows a day of three rows as one rounded total", () => {
    const view = calendarView(
      ledger({ asOf: "2026-12-15", transactions: rows }),
      "2026-12",
      "2026-12-15",
    );
    expect(view.days.find((day) => day.date === "2026-12-02")?.spentCents).toBe(500);
  });

  it("keeps future bills out of day and month spending", () => {
    const withBill = ledger({
      asOf: "2026-12-15",
      categories: [category({ id: "rent", variability: "fixed" })],
      budget: [line({ categoryId: "rent", plannedCents: 100000 })],
      recurring: [
        stream({
          id: "s",
          categoryId: "rent",
          merchant: "Landlord",
          amountCents: -100000,
          lastDate: "2026-11-20",
          nextDate: "2026-12-20",
        }),
      ],
      transactions: [spend("x", "2026-12-03", 5000, "rent")],
    });
    const view = calendarView(withBill, "2026-12", "2026-12-15");
    const due = view.days.find((day) => day.date === "2026-12-20");
    expect(due).toMatchObject({ spentCents: 0, futureBillCents: 100000 });
    expect(view.totalCents).toBe(5000);
    expect(view.futureBillCents).toBe(100000);
  });
});
