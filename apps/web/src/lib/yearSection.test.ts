import {
  comparePeriod,
  demoSnapshot,
  flexibleAverage,
  includedFlexible,
  periodOf,
  type Snapshot,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { categoryChanges, lastYearSpan, priorYearCovered, yearMonths } from "./yearSection.ts";

describe("yearMonths", () => {
  it("lists twelve months and uses the chart's average month", () => {
    const snapshot = demoSnapshot();
    const year = yearMonths(snapshot, 2030, "2030-12-10");
    expect(year.months).toHaveLength(12);
    expect(year.months[0]?.month).toBe("2030-01");
    expect(year.avgCents).toBe(flexibleAverage(snapshot, "2030-12", "2030-12-10").monthCents);
    expect(year.totalCents).toBe(year.months.reduce((s, m) => s + m.cents, 0));
  });
  it("agrees with the hero chart reference total", () => {
    const snapshot = demoSnapshot();
    const cmp = comparePeriod(
      includedFlexible(snapshot),
      periodOf("month", "2030-12-01"),
      "2030-12-10",
      "usual",
    );
    expect(yearMonths(snapshot, 2030, "2030-12-10").avgCents).toBe(cmp.referenceTotalCents);
  });
  it("uses the selected month when one is given", () => {
    const snapshot = demoSnapshot();
    expect(yearMonths(snapshot, 2030, "2030-12-10", undefined, "2030-09").avgCents).toBe(
      flexibleAverage(snapshot, "2030-09", "2030-12-10").monthCents,
    );
  });
  it("counts months that have not started as empty", () => {
    const year = yearMonths(demoSnapshot(), 2030, "2030-03-05");
    expect(year.months.slice(3).every((m) => m.cents === 0)).toBe(true);
  });
});

describe("lastYearSpan", () => {
  it("runs Jan 1 to today in the current year and the full year in a past one", () => {
    expect(lastYearSpan(2030, "2030-12-10")).toEqual({
      from: "2030-01-01",
      to: "2030-12-10",
      priorFrom: "2029-01-01",
      priorTo: "2029-12-10",
    });
    expect(lastYearSpan(2028, "2030-12-10").to).toBe("2028-12-31");
  });
  it("clamps Feb 29", () => {
    expect(lastYearSpan(2028, "2028-02-29").priorTo).toBe("2027-02-28");
  });
});

const slice = (name: string, cents: number) => ({ categoryId: name, name, group: "g", cents });

describe("categoryChanges", () => {
  it("ranks categories by the size of the move against last year", () => {
    const rows = categoryChanges(
      [slice("Rent", 100000), slice("Coffee", 5000), slice("Travel", 90000)],
      [slice("Rent", 100000), slice("Coffee", 4000), slice("Travel", 20000)],
    );
    expect(rows.map((r) => [r.name, r.delta])).toEqual([
      ["Travel", 70000],
      ["Coffee", 1000],
    ]);
  });
  it("shows nothing when last year has no spending", () => {
    expect(categoryChanges([slice("Rent", 100000)], [])).toEqual([]);
  });
});

describe("priorYearCovered", () => {
  const startingOn = (date: string): Snapshot => {
    const base = demoSnapshot();
    return { ...base, transactions: base.transactions.map((t) => ({ ...t, date })) };
  };
  it("is true when data starts by the prior year's January", () => {
    expect(priorYearCovered(startingOn("2029-01-10"), 2030)).toBe(true);
  });
  it("is false when data starts partway through the prior year", () => {
    expect(priorYearCovered(startingOn("2029-06-10"), 2030)).toBe(false);
  });
  it("is false when the loaded window starts after the prior year's January", () => {
    expect(priorYearCovered(startingOn("2029-01-10"), 2030, "2029-06-01")).toBe(false);
  });
});
