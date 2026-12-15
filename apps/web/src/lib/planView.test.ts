import { type Category, vsAverageCents } from "@finances/core";
import { describe, expect, it } from "vitest";
import type { BudgetSection } from "./budget.ts";
import {
  daysLeft,
  hiddenRow,
  leftCents,
  overLabel,
  type PlanRow,
  planRows,
  planSpending,
  planTotals,
  shownRows,
  uncategorizedRow,
  unusedYearly,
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
      shownSpentCents: 28000,
      availableCents: 37000,
      pct: 0.4,
      tone: "good",
    },
    {
      category: category("coffee"),
      plannedCents: 0,
      rolloverCents: 0,
      spentCents: 4600,
      shownSpentCents: 4600,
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

  it("moves the average's spent total by the rounding of the rows", () => {
    const average = { monthCents: 66700, toDateCents: 29000, spentCents: 32600 };
    const lifted = rows.map((r, i) =>
      i === 0 ? { ...r, shownSpentCents: r.spentCents + 100 } : r,
    );
    expect(planTotals(lifted, average).spentCents).toBe(32700);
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
  shownSpentCents: undefined,
  avgMonthCents,
  avgToDateCents,
});

describe("shownRows", () => {
  it("rounds the spent and average columns so each adds up to the rounded total", () => {
    const list = [
      row("a", 11040, 43633, 10040),
      row("b", 11040, 26888, 10040),
      row("c", 11040, 6346, 10040),
    ];
    const shown = shownRows(list, () => false);
    const sum = (pick: (r: PlanRow) => number) => shown.reduce((n, r) => n + pick(r), 0);
    expect(sum((r) => r.avgMonthCents)).toBe(Math.round(76867 / 100) * 100);
    expect(sum((r) => r.spentCents)).toBe(Math.round(33120 / 100) * 100);
  });

  it("rounds by-today so the chips add up to the rounded spent less the rounded by-today", () => {
    const list = [
      row("a", 40640, 45099, 45099),
      row("b", 32050, 26950, 26950),
      row("c", 6850, 6410, 6410),
      row("d", 34550, 24540, 24540),
    ];
    const shown = shownRows(list, () => false);
    const chips = shown.reduce((n, r) => n + vsAvgCents(r), 0);
    const spent = list.reduce((n, r) => n + r.spentCents, 0);
    const avg = list.reduce((n, r) => n + r.avgToDateCents, 0);
    expect(chips).toBe(vsAverageCents(spent, avg));
    expect(shown.reduce((n, r) => n + r.avgToDateCents, 0)).toBe(Math.round(avg / 100) * 100);
  });

  it("takes spent from the whole-month rounding when the row carries it", () => {
    const shown = shownRows([{ ...row("a", 40640, 1, 1), shownSpentCents: 40700 }], () => false);
    expect(shown[0]?.spentCents).toBe(40700);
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
      shownSpentCents: 4000,
      avgMonthCents: 9000,
      avgToDateCents: 3000,
    });
  });

  it("is null when nothing is hidden or turned off", () => {
    expect(hiddenRow([category("food")], averages, spending, [])).toBeNull();
    expect(hiddenRow([hidden], averages, spending, ["tea"])).toBeNull();
  });

  it("is null with nothing spent or averaged unless unused rows are shown", () => {
    const none = new Map<string, never>();
    expect(hiddenRow([hidden], none, [], [], false)).toBeNull();
    expect(hiddenRow([hidden], none, [], [], true)).toMatchObject({ id: "hidden" });
  });
});

describe("uncategorizedRow", () => {
  const food = category("food");
  const lost = { categoryId: null, amountCents: -14800 };
  const spending = planSpending(
    [food],
    [{ categoryId: "food", amountCents: -5000 }, lost, { categoryId: null, amountCents: 2000 }],
  );
  const avgs = new Map([
    ["Uncategorized", { categoryId: "Uncategorized", avgMonthCents: 4000, avgToDateCents: 1000 }],
  ]);

  it("drops uncategorized money in from plan spending", () => {
    expect(spending).toHaveLength(2);
  });

  it("is its own row for uncategorized money out", () => {
    expect(uncategorizedRow([food], avgs, spending)).toMatchObject({
      id: "uncategorized",
      name: "Uncategorized",
      spentCents: 14800,
      shownSpentCents: 14800,
      avgMonthCents: 4000,
      avgToDateCents: 1000,
      hidden: true,
    });
  });

  it("adds up with the flexible rows to the header spent", () => {
    const flexible = planRows(section, averages);
    const extra = uncategorizedRow([food], avgs, spending);
    const total = (list: PlanRow[]) => list.reduce((n, r) => n + r.spentCents, 0);
    const rowsWith = [...flexible, ...(extra ? [extra] : [])];
    const header = planTotals(rowsWith, {
      monthCents: 0,
      toDateCents: 0,
      spentCents: total(flexible) + 14800,
    });
    expect(header.spentCents).toBe(total(rowsWith));
  });

  it("is null when nothing is uncategorized", () => {
    expect(
      uncategorizedRow([food], new Map(), [{ categoryId: "food", amountCents: -100 }]),
    ).toBeNull();
  });
});

describe("avg to date column", () => {
  it("spent minus the avg to date shown equals the chip amount", () => {
    const shown = shownRows(planRows(section, averages), () => false);
    for (const row of shown) {
      expect(row.spentCents - row.avgToDateCents).toBe(vsAvgCents(row));
    }
  });
});

describe("unusedYearly", () => {
  const row = (over: Partial<PlanRow>): PlanRow => ({
    id: "legal",
    name: "Legal",
    group: "Other",
    spentCents: 0,
    avgMonthCents: 0,
    avgToDateCents: 0,
    plannedCents: 0,
    rolloverCents: 0,
    capCents: 0,
    ...over,
  });
  it("folds a row with no plan and no spend whatever its average", () => {
    expect(unusedYearly(row({ avgMonthCents: 12_500, avgToDateCents: 6_000 }))).toBe(true);
  });
  it("keeps a row with spend or a plan", () => {
    expect(unusedYearly(row({ spentCents: 100 }))).toBe(false);
    expect(unusedYearly(row({ plannedCents: 5_000, capCents: 5_000 }))).toBe(false);
  });
});
