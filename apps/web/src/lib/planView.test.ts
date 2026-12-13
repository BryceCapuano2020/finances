import type { Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import type { BudgetSection } from "./budget.ts";
import type { ChecklistRow } from "./fixedChecklist.ts";
import {
  billSums,
  daysLeft,
  leftCents,
  overLabel,
  planRows,
  planTotals,
  vsAvgCents,
} from "./planView.ts";

const category = (id: string): Category => ({
  id,
  name: id,
  group: "g",
  kind: "expense",
  variability: "flexible",
  rollover: false,
  emoji: "",
  disabled: false,
});

const section: BudgetSection = {
  key: "flexible",
  label: "Flex",
  plannedCents: 0,
  spentCents: 0,
  rows: [
    {
      category: category("food"),
      plannedCents: 60000,
      rolloverCents: 5000,
      spentCents: 28000,
      availableCents: 37000,
      pct: 0.4,
      tone: "good",
    },
    {
      category: category("coffee"),
      plannedCents: 0,
      rolloverCents: 0,
      spentCents: 4600,
      availableCents: -4600,
      pct: 2,
      tone: "bad",
    },
  ],
};
const averages = new Map([
  ["food", { categoryId: "food", avgMonthCents: 57500, avgToDateCents: 25000 }],
  ["coffee", { categoryId: "coffee", avgMonthCents: 9200, avgToDateCents: 4000 }],
]);
const rows = planRows(section, averages);

describe("planRows", () => {
  it("joins each category with its average and plan", () => {
    expect(rows.map((r) => [r.id, r.avgMonthCents, r.avgToDateCents, r.plannedCents])).toEqual([
      ["food", 57500, 25000, 60000],
      ["coffee", 9200, 4000, 0],
    ]);
  });

  it("measures spending against the average by today and against the plan", () => {
    expect(vsAvgCents(rows[0] as (typeof rows)[number])).toBe(3000);
    expect(leftCents(rows[0] as (typeof rows)[number])).toBe(37000);
    expect(leftCents(rows[1] as (typeof rows)[number])).toBe(-4600);
  });

  it("totals spending, average and only the rows that have a plan", () => {
    expect(planTotals(rows)).toEqual({
      spentCents: 32600,
      avgMonthCents: 66700,
      avgToDateCents: 29000,
      plannedCents: 65000,
      count: 2,
    });
  });
});

describe("daysLeft", () => {
  it("counts the days after today in the current month only", () => {
    expect(daysLeft("2030-12", "2030-12-13")).toBe(18);
    expect(daysLeft("2030-11", "2030-12-13")).toBe(0);
    expect(daysLeft("2031-01", "2030-12-13")).toBe(31);
  });
});

describe("billSums", () => {
  const row = (plannedCents: number, spentCents: number): ChecklistRow => ({
    id: String(plannedCents),
    name: "Bill",
    group: "",
    date: null,
    plannedCents,
    spentCents,
    unpaidCents: Math.max(0, plannedCents - spentCents),
  });

  it("sums what is still unpaid and floors each row at zero", () => {
    const sums = billSums([row(150000, 150000), row(4500, 1000), row(12000, 15000)]);
    expect(sums.leftCents).toBe(3500);
    expect(sums.totalCents).toBe(166500);
    expect(sums.paidCents).toBe(163000);
  });
});

describe("overLabel", () => {
  it("shows whole dollars when the overspend is a dollar or more", () => {
    expect(overLabel(700)).toBe("$7 over");
  });

  it("shows cents when the overspend is under a dollar", () => {
    expect(overLabel(23)).toBe("$0.23 over");
  });
});
