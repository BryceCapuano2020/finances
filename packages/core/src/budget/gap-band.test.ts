import { describe, expect, it } from "vitest";
import { gapChart, gapSeries, isMeaningfulGap } from "./gap-band.ts";

describe("gapSeries", () => {
  it("is this period minus the comparison, with a flat projection", () => {
    const { line, projection } = gapSeries([0, 100, 250], [0, 150, 200, 400, 500], true);
    expect(line).toEqual([0, -50, 50]);
    expect(projection).toEqual([50, 50, 50]);
  });

  it("has no projection when it is not shown", () => {
    expect(gapSeries([0, 100], [0, 80, 90], false).projection).toBeNull();
  });

  it("reads a missing comparison day as $0", () => {
    expect(gapSeries([0, 100, 300], [0, 50], true)).toEqual({
      line: [0, 50, 300],
      projection: [300],
    });
  });
});

describe("gapChart", () => {
  it("centres zero and mirrors the ticks", () => {
    const chart = gapChart([0, 5000, -3000], [-3000, -3000], 5);
    expect(chart.line).toEqual([
      { x: 0, y: 0.5 },
      { x: 0.25, y: 0.25 },
      { x: 0.5, y: 0.65 },
    ]);
    expect(chart.end).toEqual(chart.line[2]);
    expect(chart.projection).toEqual([
      { x: 0.5, y: 0.65 },
      { x: 0.75, y: 0.65 },
    ]);
    expect(chart.ticks).toEqual([
      { cents: -10_000, y: 1 },
      { cents: -5_000, y: 0.75 },
      { cents: 0, y: 0.5 },
      { cents: 5_000, y: 0.25 },
      { cents: 10_000, y: 0 },
    ]);
  });

  it("covers the projection and rounds up to a symmetric nice range", () => {
    const chart = gapChart([0, 24600], [24600, 24600], 5);
    expect(chart.ticks.map((t) => t.cents)).toEqual([-40000, -20000, 0, 20000, 40000]);
    expect(chart.projection?.every((p) => p.y > 0 && p.y < 0.5)).toBe(true);
  });

  it("keeps whole dollar ticks when there is no gap", () => {
    const chart = gapChart([0], null, 2);
    expect(chart.ticks.map((t) => t.cents)).toEqual([-1_000, -500, 0, 500, 1_000]);
    expect(chart.end).toEqual({ x: 0, y: 0.5 });
  });
});

describe("isMeaningfulGap", () => {
  it("needs more than the larger of $25 and 15% of usual", () => {
    expect(isMeaningfulGap(2_500, 10_000)).toBe(false);
    expect(isMeaningfulGap(-2_501, 10_000)).toBe(true);
    expect(isMeaningfulGap(15_000, 100_000)).toBe(false);
    expect(isMeaningfulGap(15_001, 100_000)).toBe(true);
  });
});
