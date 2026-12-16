import { describe, expect, it } from "vitest";
import { daysLeft, overLabel, type PlanRow, unusedYearly } from "./planView.ts";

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

describe("unusedYearly", () => {
  const row = (over: Partial<PlanRow>): PlanRow => ({
    id: "legal",
    name: "Legal",
    group: "Other",
    planCents: 0,
    rolloverCents: 0,
    spentCents: 0,
    leftCents: 0,
    overCents: 0,
    unplanned: true,
    editPlanCents: 0,
    bar: null,
    avgBar: null,
    avgMonthCents: 0,
    avgToDateCents: 0,
    ...over,
  });
  it("folds a row with no plan and no spend whatever its average", () => {
    expect(unusedYearly(row({ avgMonthCents: 12_500, avgToDateCents: 6_000 }))).toBe(true);
  });
  it("keeps a row with spend or a plan", () => {
    expect(unusedYearly(row({ spentCents: 100 }))).toBe(false);
    expect(unusedYearly(row({ planCents: 5_000 }))).toBe(false);
  });
});
