import { DEMO_TODAY, demoSnapshot, periodOf } from "@finances/core";
import { describe, expect, it } from "vitest";
import { categoryPage } from "../category-page.ts";
import { overview } from "../overview/index.ts";
import { transactions } from "../transactions.ts";

const context = (preferences: object = {}) =>
  ({ snapshot: { ...demoSnapshot(), preferences }, today: DEMO_TODAY }) as never;

const run = (view: typeof overview, preferences: object, params: object = {}) =>
  view(context(preferences), params as never) as Record<string, any>;

describe("gap shading", () => {
  const month = { period: periodOf("month", DEMO_TODAY) };
  const chart = (preferences: object, params: object = month) =>
    run(overview, preferences, params).chart;

  it("is off by default", () => {
    expect(chart({}).shade).toEqual([]);
  });

  it("shades the month between the two lines, under or over", () => {
    const { shade, current, reference } = chart({ gapShading: true });
    expect(shade.length).toBeGreaterThan(0);
    for (const area of shade)
      for (const { index, cents } of area.points) {
        const at = Math.floor(index);
        if (at !== index) continue;
        const gap = current[at] - reference[at];
        expect([current[at], reference[at]]).toContain(cents);
        if (gap !== 0) expect(gap < 0).toBe(area.under);
      }
  });

  it("stays off the difference chart and other periods", () => {
    expect(chart({ gapShading: true, spendingChart: "difference" }).shade).toEqual([]);
    expect(chart({ gapShading: true }, { period: periodOf("year", DEMO_TODAY) }).shade).toEqual([]);
  });
});

describe("category icons", () => {
  const rows = (preferences: object) =>
    run(transactions, preferences).groups.flatMap((g: any) => g.rows);

  it("keeps the merchant logo by default", () => {
    expect(rows({}).some((r: any) => r.icon && r.logoUrl)).toBe(true);
  });

  it("puts the category icon in place of the logo", () => {
    const shown = rows({ categoryIcons: true });
    expect(shown.filter((r: any) => r.icon && r.logoUrl)).toEqual([]);
  });
});

describe("merchant trend", () => {
  const merchants = (preferences: object) => {
    const id = demoSnapshot().categories.find((c) => c.name === "Groceries")?.id;
    return run(categoryPage, preferences, { id }).topYear.rows;
  };

  it("draws nothing by default", () => {
    expect(merchants({}).every((m: any) => m.trend === null)).toBe(true);
  });

  it("carries the monthly figures beside each top merchant", () => {
    expect(merchants({ merchantSpark: true }).some((m: any) => m.trend.length > 2)).toBe(true);
  });
});
