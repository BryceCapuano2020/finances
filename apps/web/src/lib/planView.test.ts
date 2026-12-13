import type { Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import type { BudgetSection } from "./budget.ts";
import {
  daysLeft,
  hiddenRow,
  leftCents,
  overLabel,
  planRows,
  planTotals,
  shownRows,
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

describe("overLabel", () => {
  it("shows whole dollars when the overspend is a dollar or more", () => {
    expect(overLabel(700)).toBe("$7 over");
  });

  it("shows cents when the overspend is under a dollar", () => {
    expect(overLabel(23)).toBe("$0.23 over");
  });
});

const row = (id: string, spentCents: number, avgMonthCents: number, avgToDateCents: number) => ({
  ...(rows[0] as (typeof rows)[number]),
  id,
  spentCents,
  avgMonthCents,
  avgToDateCents,
});

describe("shownRows", () => {
  it("rounds the spent and average columns so each adds up to the rounded total and leaves by-today alone", () => {
    const list = [
      row("a", 11040, 43633, 10040),
      row("b", 11040, 26888, 10040),
      row("c", 11040, 6346, 10040),
    ];
    const shown = shownRows(list, () => false);
    const sum = (pick: (r: (typeof list)[number]) => number) =>
      shown.reduce((n, r) => n + pick(r), 0);
    expect(sum((r) => r.avgMonthCents)).toBe(Math.round(76867 / 100) * 100);
    expect(sum((r) => r.spentCents)).toBe(Math.round(33120 / 100) * 100);
    expect(shown.map((r) => r.avgToDateCents)).toEqual([10040, 10040, 10040]);
  });

  it("leaves skipped rows out of the apportioning and unrounded", () => {
    const list = [row("a", 1050, 1050, 1050), row("b", 1050, 1050, 1050)];
    const shown = shownRows(list, (r) => r.id === "b");
    expect(shown.map((r) => r.avgMonthCents)).toEqual([1100, 1050]);
  });
});

describe("hiddenRow", () => {
  const hidden = { ...category("tea"), disabled: true };
  const spending = [
    { categoryId: "tea", amountCents: -4000 },
    { categoryId: "food", amountCents: -900 },
  ];

  it("adds up the hidden flexible categories into one row", () => {
    const avgs = new Map([
      ["tea", { categoryId: "tea", avgMonthCents: 9000, avgToDateCents: 3000 }],
    ]);
    const found = hiddenRow([category("food"), hidden], avgs, spending, []);
    expect(found).toMatchObject({
      id: "hidden",
      name: "Hidden",
      spentCents: 4000,
      avgMonthCents: 9000,
      avgToDateCents: 3000,
    });
  });

  it("is null when nothing is hidden or turned off", () => {
    expect(hiddenRow([category("food")], averages, spending, [])).toBeNull();
    expect(hiddenRow([hidden], averages, spending, ["tea"])).toBeNull();
  });
});
