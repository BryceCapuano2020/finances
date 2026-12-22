import { describe, expect, it } from "vitest";
import { formatDollars } from "../money.ts";
import { paceAxis, paceChart } from "./pace-axis.ts";

describe("paceAxis", () => {
  const rows: [string, number[], number | null, number[]][] = [
    ["a quiet month gets the minimum axis", [0, 2_000], null, [0, 2_500, 5_000, 7_500, 10_000]],
    ["rounds the top up to a tick", [0, 130_000], null, [0, 50_000, 100_000, 150_000]],
    ["grows to fit a plan above the spend", [0, 30_000], 250_000, [0, 100_000, 200_000, 300_000]],
    ["ignores a null plan", [0, 120_000], null, [0, 50_000, 100_000, 150_000]],
    ["does not shrink for a small plan", [0, 120_000], 10_000, [0, 50_000, 100_000, 150_000]],
  ];
  it.each(rows)("%s", (_name, values, plan, ticks) => {
    const axis = paceAxis(values, plan);
    expect(axis.ticks).toEqual(ticks);
    expect(axis.topCents).toBe(ticks.at(-1));
  });

  it("puts the top tick at or above every value and the plan", () => {
    for (const [values, plan] of [
      [[0, 99_999], 100_001],
      [[0, 7], 1],
      [[0, 1_234_567], 2_345_678],
    ] as const) {
      const axis = paceAxis([...values], plan);
      expect(axis.topCents).toBeGreaterThanOrEqual(Math.max(...values, plan));
    }
  });

  it("always starts at $0 and labels whole dollars", () => {
    const axis = paceAxis([0, 13_579], 20_000);
    expect(axis.ticks[0]).toBe(0);
    for (const c of axis.ticks) expect(formatDollars(c)).toMatch(/^\$[\d,]+$/);
    expect(axis.ticks.every((c) => c % 100 === 0)).toBe(true);
  });

  it("ignores negative values when sizing the top", () => {
    expect(paceAxis([0, -5_000], null).ticks[0]).toBe(0);
  });
});

interface Lines {
  current: number[];
  reference: number[];
  projection: number[] | null;
}

const chartOf = (lines: Lines, plan: number | null = null) =>
  paceChart({
    ...lines,
    planCents: plan,
    axis: paceAxis([...lines.current, ...lines.reference, ...(lines.projection ?? [])], plan),
  });

describe("paceChart", () => {
  const chart = chartOf({
    current: [0, 100, 200],
    reference: [0, 100, 200, 300, 400],
    projection: [200, 250, 350],
  });

  it("places every point on the $100 axis", () => {
    expect(chart.line).toEqual([
      { x: 0, y: 1 },
      { x: 0.25, y: 0.99 },
      { x: 0.5, y: 0.98 },
    ]);
    expect(chart.referenceLine.at(-1)).toEqual({ x: 1, y: 0.96 });
    expect(chart.projection).toEqual([
      { x: 0.5, y: 0.98 },
      { x: 0.75, y: 0.975 },
      { x: 1, y: 0.965 },
    ]);
    expect(chart.end).toEqual({ x: 0.5, y: 0.98 });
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
      chartOf({ current: [0, 1], reference: [0, 1, 2], projection: null }).projection,
    ).toBeNull();
  });

  it("handles an empty reference", () => {
    const empty = chartOf({ current: [0, 50], reference: [], projection: null });
    expect(empty.line).toHaveLength(2);
    expect(empty.referenceLine).toEqual([]);
  });

  it("ends a chart with no points at the start", () => {
    expect(chartOf({ current: [], reference: [], projection: null }).end).toEqual({ x: 0, y: 1 });
  });

  it("reports the top of the axis in cents above the highest value", () => {
    const high = chartOf({ current: [0, 500], reference: [0, 900], projection: null });
    expect(high.top).toBeGreaterThan(900);
    expect(high.referenceLine.at(-1)?.y).toBeCloseTo(1 - 900 / high.top);
  });

  it("keeps a floor under the axis so an empty chart has whole dollar ticks", () => {
    const empty = chartOf({ current: [0], reference: [], projection: null });
    expect(empty.top).toBe(10_000);
    const small = chartOf({ current: [0, 560], reference: [], projection: null });
    expect(small.top % 100).toBe(0);
  });

  it("grows the axis to fit a plan above every line", () => {
    const plan = chartOf({ current: [0, 500], reference: [], projection: null }, 400_000);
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
    const below = chartOf({
      current: [0, -20000, -50000],
      reference: [0, 10000, 20000, 30000],
      projection: null,
    });
    const ys = [...below.line, ...below.referenceLine].map((p) => p.y);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(1);
    expect(below.zero).toBeLessThan(1);
    expect(below.line[0]?.y).toBe(below.zero);
    expect(below.bottom).toBeCloseTo(-56_000);
  });

  it("keeps the zero baseline at the bottom without negatives", () => {
    expect(chart.zero).toBe(1);
    expect(chart.bottom).toBe(0);
  });
});

describe("paceChart for a month that is mostly money back", () => {
  const chart = chartOf({ current: [0, -23_000, -23_000], reference: [], projection: null });

  it("labels the axis below zero with ticks spread over the whole plot", () => {
    expect(chart.ticks.map((t) => t.cents)).toEqual([-20_000, -10_000, 0, 10_000]);
    expect(chart.top).toBe(10_000);
    expect(chart.ticks.find((t) => t.cents === 0)?.y).toBeCloseTo(chart.zero);
    for (const t of chart.ticks) {
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeLessThanOrEqual(1);
    }
  });

  it("keeps the top tick above every line", () => {
    const mixed = chartOf({ current: [0, -50_000], reference: [0, 30_000], projection: null });
    expect(mixed.ticks.at(-1)?.cents).toBeGreaterThanOrEqual(30_000);
    expect(mixed.ticks.at(-1)?.y).toBeCloseTo(0);
  });
});

describe("paceChart just one tick below zero", () => {
  it("keeps the quiet month's ticks", () => {
    const chart = chartOf({ current: [0, -2_510], reference: [], projection: null });
    expect(chart.ticks.map((t) => t.cents)).toEqual([0, 2_500, 5_000, 7_500, 10_000]);
  });
});
