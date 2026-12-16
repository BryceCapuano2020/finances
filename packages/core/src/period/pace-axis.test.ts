import { describe, expect, it } from "vitest";
import { formatDollars } from "../money.ts";
import { paceAxis } from "./pace-axis.ts";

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
