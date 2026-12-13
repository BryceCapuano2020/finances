import { describe, expect, it } from "vitest";
import { axisTicks } from "./chartScale.ts";
import { spendChart } from "./spendChart.ts";

describe("spendChart", () => {
  const chart = spendChart({
    current: [0, 100, 200],
    reference: [0, 100, 200, 300, 400],
    projection: [200, 250, 350],
  });

  it("spreads both curves across the full width", () => {
    expect(chart.line[0]).toEqual({ x: 0, y: expect.any(Number) });
    expect(chart.referenceLine.at(-1)?.x).toBe(1);
    expect(chart.line.at(-1)?.x).toBe(0.5);
  });
  it("puts zero on the baseline and the biggest value below the top", () => {
    expect(chart.line[0]?.y).toBe(1);
    const tops = [...chart.line, ...chart.referenceLine].map((p) => p.y);
    expect(Math.min(...tops)).toBeGreaterThan(0);
  });
  it("draws the projection from today to the end, step by step", () => {
    expect(chart.projection).toHaveLength(3);
    expect(chart.projection?.[0]).toEqual(chart.line.at(-1));
    expect(chart.projection?.[1]?.x).toBe(0.75);
    expect(chart.projection?.at(-1)?.x).toBe(1);
  });
  it("has no projection without one", () => {
    expect(
      spendChart({ current: [0, 1], reference: [0, 1, 2], projection: null }).projection,
    ).toBeNull();
  });
  it("shades the gap in the tone of who leads", () => {
    expect(chart.shadeTone).toBe("pos");
    expect(
      spendChart({ current: [0, 500], reference: [0, 100, 200], projection: null }).shadeTone,
    ).toBe("neg");
  });
  it("handles an empty reference", () => {
    const empty = spendChart({ current: [0, 50], reference: [], projection: null });
    expect(empty.line).toHaveLength(2);
    expect(empty.referenceLine).toEqual([]);
    expect(empty.shadeTone).toBeNull();
  });

  it("reports the top of the axis in cents above the highest value", () => {
    const high = spendChart({ current: [0, 500], reference: [0, 900], projection: null });
    expect(high.top).toBeGreaterThan(900);
    expect(high.referenceLine.at(-1)?.y).toBeCloseTo(1 - 900 / high.top);
  });

  it("keeps a floor under the axis so an empty chart has distinct whole dollar ticks", () => {
    const empty = spendChart({ current: [0], reference: [], projection: null });
    expect(axisTicks(empty.top)).toEqual([0, 500, 1000]);
    const small = spendChart({ current: [0, 560], reference: [], projection: null });
    expect(axisTicks(small.top).every((c) => c % 100 === 0)).toBe(true);
  });
});
