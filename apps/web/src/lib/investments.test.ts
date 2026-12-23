import { describe, expect, it } from "vitest";
import { demoInvestments } from "../fixtures.ts";
import {
  hasHistory,
  INVESTMENT_RANGES,
  investmentFrom,
  percentLabel,
  performanceVisible,
  toSeries,
} from "./investments.ts";

describe("investmentFrom", () => {
  it("steps back by range and caps ALL at the API limit", () => {
    expect(INVESTMENT_RANGES).toEqual(["1Y", "3Y", "ALL"]);
    expect(investmentFrom("1Y", "2030-12-10")).toBe("2029-12-10");
    expect(investmentFrom("3Y", "2030-12-10")).toBe("2027-12-11");
    expect(investmentFrom("ALL", "2030-12-10")).toBe("2025-12-11");
  });
  it("starts ALL where the net worth history starts, within the API limit", () => {
    expect(investmentFrom("ALL", "2030-12-10", "2028-03-01")).toBe("2028-03-01");
    expect(investmentFrom("ALL", "2030-12-10", "2010-01-01")).toBe("2025-12-11");
    expect(investmentFrom("1Y", "2030-12-10", "2030-06-01")).toBe("2029-12-10");
  });
});

describe("toSeries", () => {
  it("maps value points to chart points", () => {
    expect(toSeries([{ date: "2030-12-01", valueCents: 500 }])).toEqual([
      { date: "2030-12-01", cents: 500 },
    ]);
    expect(toSeries(undefined)).toEqual([]);
  });
});

describe("percentLabel", () => {
  it("signs and rounds, dashes when missing", () => {
    expect(percentLabel(0.0843)).toBe("+8.4%");
    expect(percentLabel(-0.021)).toBe("-2.1%");
    expect(percentLabel(null)).toBe("-");
  });
});

describe("hasHistory", () => {
  const p = (date: string, valueCents: number) => ({ date, valueCents });
  it("needs two distinct dates with a value", () => {
    expect(hasHistory(undefined)).toBe(false);
    expect(hasHistory([])).toBe(false);
    expect(hasHistory([p("2030-12-11", 500)])).toBe(false);
    expect(hasHistory([p("2030-12-10", 0), p("2030-12-11", 500)])).toBe(false);
    expect(hasHistory([p("2030-12-10", 400), p("2030-12-11", 500)])).toBe(true);
  });
});

describe("performanceVisible history", () => {
  const p = (date: string, valueCents: number) => ({ date, valueCents });
  // With a portfolio that holds value, only the history decides.
  const returnMeasurable = (points?: ReturnType<typeof p>[]) => performanceVisible(1, points);
  it("needs a positive start value and at least 30 days of span", () => {
    expect(returnMeasurable(undefined)).toBe(false);
    expect(returnMeasurable([p("2030-11-01", 0), p("2030-12-10", 0)])).toBe(false);
    expect(returnMeasurable([p("2030-11-20", 400), p("2030-12-10", 500)])).toBe(false);
    expect(returnMeasurable([p("2030-11-10", 400), p("2030-12-10", 500)])).toBe(true);
  });
  it("starts counting at the first positive value", () => {
    expect(returnMeasurable([p("2030-10-01", 0), p("2030-12-05", 400), p("2030-12-10", 500)])).toBe(
      false,
    );
    expect(returnMeasurable([p("2030-10-01", 0), p("2030-10-20", 400), p("2030-12-10", 500)])).toBe(
      true,
    );
  });
});

describe("demo investment returns", () => {
  it("differ by range and match the series growth", () => {
    const today = "2030-12-10";
    const totals = INVESTMENT_RANGES.map(
      (r) => demoInvestments(investmentFrom(r, today, "2025-01-01"), today).twr?.total,
    );
    expect(new Set(totals).size).toBe(3);
    const benchmarks = INVESTMENT_RANGES.map(
      (r) => demoInvestments(investmentFrom(r, today, "2025-01-01"), today).benchmark?.twr.total,
    );
    expect(new Set(benchmarks).size).toBe(3);
  }, 20_000);
});

describe("performanceVisible", () => {
  const p = (date: string, valueCents: number) => ({ date, valueCents });
  const long = [p("2030-11-10", 400), p("2030-12-10", 500)];
  it("needs holdings and enough history for a return", () => {
    expect(performanceVisible(500, long)).toBe(true);
    expect(performanceVisible(0, long)).toBe(false);
    expect(performanceVisible(500, [p("2030-12-05", 400), p("2030-12-10", 500)])).toBe(false);
    expect(performanceVisible(500, undefined)).toBe(false);
  });
});
