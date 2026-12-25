import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { windowed } from "../budget/older.ts";
import type { Cents, IsoDate } from "../domain.ts";
import { category, tx } from "../insights/testkit.ts";
import { entry, monthly } from "../testkit/schedule.ts";
import { cashFlowViews } from "./cash-flow.ts";
import { sumCents } from "./rounding.ts";

const categories = [
  category({ id: "dining", group: "Food", variability: "flexible" }),
  category({ id: "pay", kind: "income", group: "Income" }),
  category({ id: "side", kind: "income", group: "Income" }),
];
const money = (id: string, date: IsoDate, amountCents: Cents, categoryId: string) =>
  tx({ id, date, amountCents, categoryId, merchant: id });

const month = (rows: ReturnType<typeof money>[], whole = true) =>
  cashFlowViews(
    ledger({ asOf: "2026-12-15", categories, transactions: rows }),
    "2026-11-01",
    "2026-11-30",
    "2026-12-15",
    { whole },
  ).soFar;

const mixed = [
  money("pay", "2026-11-01", 300000, "pay"),
  money("out1", "2026-11-05", -2150, "side"),
  money("out2", "2026-11-06", -1200, "side"),
  spend("meal", "2026-11-07", 10000, "dining"),
];

describe("an income category below zero counts", () => {
  it.each([true, false])("lowers Income and Saved, whole dollars %s", (whole) => {
    const flow = month(mixed, whole);
    const income = whole ? 296700 : 296650;
    expect(flow.headline).toMatchObject({
      incomeCents: income,
      spentCents: 10000,
      savedCents: income - 10000,
    });
  });

  it("shows the category among the income rows with its minus, and the rows add up", () => {
    const flow = month(mixed);
    const rows = flow.nodes.filter((n) => n.kind === "income");
    expect(rows.map((n) => [n.id, n.landedCents])).toEqual([
      ["inc:pay", 300000],
      ["inc:side", -3300],
    ]);
    expect(sumCents(rows.map((n) => n.landedCents))).toBe(flow.headline.incomeCents);
  });

  it("draws no ribbon for it and no ribbon below zero", () => {
    const { chart, links } = month(mixed);
    for (const drawn of [chart.links, links]) {
      expect(drawn.every((l) => l.valueCents > 0)).toBe(true);
      expect(drawn.map((l) => l.source)).not.toContain("inc:side");
    }
    expect(chart.nodes.map((n) => n.id)).toContain("inc:side");
  });

  it("keeps no hub for one paying source beside it", () => {
    const { chart } = month(mixed);
    expect(chart.nodes.map((n) => n.kind)).not.toContain("hub");
  });

  it("lets Income go below zero, and Saved with it", () => {
    const flow = month([money("out1", "2026-11-05", -2100, "side")]);
    expect(flow.headline).toMatchObject({ incomeCents: -2100, spentCents: 0, savedCents: -2100 });
    expect(flow.saved).toEqual({ label: "From savings", amountCents: 2100 });
  });

  it("draws from savings only what reaches spending", () => {
    const flow = month([
      money("out1", "2026-11-05", -3300, "side"),
      spend("meal", "2026-11-07", 10000, "dining"),
    ]);
    expect(flow.saved).toEqual({ label: "From savings", amountCents: 13300 });
    const ribbons = flow.chart.links.filter((l) => l.source === "fromSavings");
    expect(sumCents(ribbons.map((l) => l.shownCents))).toBe(10000);
  });

  const chartOf = (rows: ReturnType<typeof money>[]) => month(rows).chart;

  it.each([
    [[money("pay", "2026-11-01", 100000, "pay"), money("out1", "2026-11-05", -90000, "side")]],
    [[money("out1", "2026-11-05", -100000, "side"), spend("meal", "2026-11-07", 1000, "dining")]],
    [[money("out1", "2026-11-05", -2100, "side")]],
    [[money("pay", "2026-11-01", 100000, "pay"), money("out1", "2026-11-05", -130000, "side")]],
  ])("draws every bar within the chart's height, case %#", (rows) => {
    const shares = chartOf(rows).nodes.map((n) => n.share);
    expect(Math.max(...shares)).toBeGreaterThan(0);
    expect(Math.max(...shares)).toBeLessThanOrEqual(1);
    expect(Math.min(...shares)).toBeGreaterThanOrEqual(0);
  });

  it("gives a row below zero no share of income", () => {
    const rows = month(mixed).nodes.filter((n) => n.kind === "income");
    expect(rows.map((n) => n.sharePercent)).toEqual([101, null]);
  });

  it("keeps the row when pay still expected cancels what has left", () => {
    const flow = cashFlowViews(
      {
        ...ledger({
          asOf: "2026-12-15",
          categories,
          transactions: [
            money("pay", "2026-12-01", 300000, "pay"),
            money("out1", "2026-12-05", -3300, "side"),
          ],
        }),
        schedule: [
          entry({
            name: "Side Payer",
            amountCents: 3300,
            anchor: "2026-12-28",
            categoryId: "side",
            cadence: monthly(28),
          }),
        ],
      },
      "2026-12-01",
      "2026-12-31",
      "2026-12-15",
    ).soFar;
    const rows = flow.nodes.filter((n) => n.kind === "income");
    expect(sumCents(rows.map((n) => n.landedCents))).toBe(flow.headline.incomeCents);
  });

  it("is the same figure for an older month read from a loaded year", () => {
    const full = ledger({ asOf: "2026-12-15", categories, transactions: mixed });
    const older = ledger({
      asOf: "2028-02-15",
      categories,
      transactions: [...mixed, money("later", "2028-01-02", 100, "pay")],
    });
    const read = (s: typeof full) =>
      cashFlowViews(s, "2026-11-01", "2026-11-30", "2028-02-15").soFar.headline;
    expect(read(windowed(older, "2027-02-01"))).toEqual(read(full));
  });
});
