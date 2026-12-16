import { describe, expect, it } from "vitest";
import { planRowView } from "./plan.ts";

const row = (
  planCents: number,
  rolloverCents: number,
  spentCents: number,
  average?: { avgMonthCents: number; avgToDateCents: number },
) =>
  planRowView({
    id: "a",
    name: "a",
    planCents,
    rolloverCents,
    spentCents,
    ...(average ? { average } : {}),
  });

describe("plan row bar", () => {
  it("fills by spent over plan plus rollover", () => {
    const bar = row(45_000, 4_000, 16_100).bar;
    expect(bar?.fill).toBeCloseTo(0.3286, 4);
    expect(bar?.spill).toBe(0);
  });

  it("has no bar when plan plus rollover is not above zero", () => {
    expect(row(20_000, -26_300, 44_500).bar).toBeNull();
  });

  it("spills past the plan when over", () => {
    const bar = row(20_000, 0, 25_000).bar;
    expect(bar?.fill).toBe(1);
    expect(bar?.spill).toBeCloseTo(0.25, 4);
  });

  it("uses the shown whole dollars", () => {
    expect(row(10_049, 0, 5_049).bar?.fill).toBe(0.5);
  });
});

describe("plan row avg bar", () => {
  it("scales spent and the to-date tick to the larger of avg month and spent", () => {
    const avgBar = row(0, 0, 18_000, { avgMonthCents: 30_000, avgToDateCents: 12_000 }).avgBar;
    expect(avgBar?.fill).toBeCloseTo(0.6, 4);
    expect(avgBar?.tick).toBeCloseTo(0.4, 4);
  });

  it("is full when spent is above the avg month", () => {
    const avgBar = row(0, 0, 40_000, { avgMonthCents: 30_000, avgToDateCents: 20_000 }).avgBar;
    expect(avgBar?.fill).toBe(1);
    expect(avgBar?.tick).toBeCloseTo(0.5, 4);
  });

  it("is null with no average and no spend", () => {
    expect(row(0, 0, 0, { avgMonthCents: 0, avgToDateCents: 0 }).avgBar).toBeNull();
  });

  it("is null without averages", () => {
    expect(row(0, 0, 18_000).avgBar).toBeNull();
  });
});
