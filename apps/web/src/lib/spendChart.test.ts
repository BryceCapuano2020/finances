import { paceAxis } from "@finances/core";
import { describe, expect, it } from "vitest";
import { spendChart as chartOf } from "./spendChart.ts";

type Input = Omit<Parameters<typeof chartOf>[0], "axis" | "planCents">;
const spendChart = (input: Input, plan: number | null = null) =>
  chartOf({
    ...input,
    planCents: plan,
    axis: paceAxis([...input.current, ...input.reference, ...(input.projection ?? [])], plan),
  });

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
  it("handles an empty reference", () => {
    const empty = spendChart({ current: [0, 50], reference: [], projection: null });
    expect(empty.line).toHaveLength(2);
    expect(empty.referenceLine).toEqual([]);
  });

  it("reports the top of the axis in cents above the highest value", () => {
    const high = spendChart({ current: [0, 500], reference: [0, 900], projection: null });
    expect(high.top).toBeGreaterThan(900);
    expect(high.referenceLine.at(-1)?.y).toBeCloseTo(1 - 900 / high.top);
  });

  it("keeps a floor under the axis so an empty chart has whole dollar ticks", () => {
    const empty = spendChart({ current: [0], reference: [], projection: null });
    expect(empty.top).toBe(10_000);
    const small = spendChart({ current: [0, 560], reference: [], projection: null });
    expect(small.top % 100).toBe(0);
  });

  it("grows the axis to fit a plan above every line", () => {
    const plan = spendChart({ current: [0, 500], reference: [], projection: null }, 400_000);
    expect(plan.top).toBeGreaterThanOrEqual(400_000);
    expect(plan.planY).toBeGreaterThanOrEqual(0);
    expect(plan.planY).toBeLessThan(1);
  });

  it("draws ticks from the axis with zero on the baseline and none without a plan", () => {
    expect(chart.ticks[0]).toEqual({ cents: 0, y: 1 });
    expect(chart.ticks.at(-1)?.y).toBeCloseTo(0);
    expect(chart.planY).toBeNull();
  });

  it("keeps negative values inside the plot", () => {
    const below = spendChart({
      current: [0, -20000, -50000],
      reference: [0, 10000, 20000, 30000],
      projection: null,
    });
    const ys = [...below.line, ...below.referenceLine].map((p) => p.y);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(1);
    expect(below.zero).toBeLessThan(1);
    expect(below.line[0]?.y).toBe(below.zero);
    expect(below.bottom).toBeLessThan(0);
  });
  it("keeps the zero baseline at the bottom without negatives", () => {
    expect(chart.zero).toBe(1);
    expect(chart.bottom).toBe(0);
  });
});
