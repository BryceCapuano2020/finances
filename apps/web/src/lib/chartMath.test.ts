import { describe, expect, it } from "vitest";
import { indexTicks, paddedExtent, spreadLabels } from "./chartMath.ts";

describe("paddedExtent", () => {
  it("pads the range so small moves stay small", () => {
    const [lo, hi] = paddedExtent([1000, 1100]);
    expect(lo).toBeLessThan(1000);
    expect(hi).toBeGreaterThan(1100);
  });
  it("never starts at the minimum exactly", () => {
    const [lo] = paddedExtent([500, 900]);
    expect(lo).toBeLessThan(500);
  });
  it("widens a flat series around its value", () => {
    const [lo, hi] = paddedExtent([1000, 1000]);
    expect(lo).toBeLessThan(1000);
    expect(hi).toBeGreaterThan(1000);
  });
  it("handles empty input", () => {
    expect(paddedExtent([])).toEqual([0, 1]);
  });
});

describe("spreadLabels", () => {
  const gap = 30;
  const apart = (ys: number[]) => {
    const sorted = [...ys].sort((a, b) => a - b);
    return sorted.every((y, i) => i === 0 || y - (sorted[i - 1] ?? 0) >= gap - 1e-9);
  };
  it("leaves labels that already fit", () => {
    expect(spreadLabels([10, 80, 200], gap, 0, 220)).toEqual([10, 80, 200]);
  });
  it("nudges overlapping labels apart and keeps their order", () => {
    const out = spreadLabels([100, 104, 108], gap, 0, 220);
    expect(apart(out)).toBe(true);
    expect(out[0]).toBeLessThan(out[1] ?? 0);
    expect(out[1]).toBeLessThan(out[2] ?? 0);
  });
  it("keeps the input order for unsorted input", () => {
    const out = spreadLabels([120, 100], gap, 0, 220);
    expect(apart(out)).toBe(true);
    expect(out[0]).toBeGreaterThan(out[1] ?? 0);
  });
  it("stays inside the bounds", () => {
    const out = spreadLabels([2, 4, 218, 219], gap, 0, 220);
    expect(apart(out)).toBe(true);
    expect(Math.min(...out)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...out)).toBeLessThanOrEqual(220);
  });
  it("handles no labels", () => {
    expect(spreadLabels([], gap, 0, 220)).toEqual([]);
  });
});

describe("indexTicks", () => {
  it("steps by one even gap from the first index", () => {
    expect(indexTicks(31, 5)).toEqual([1, 8, 15, 22, 29]);
    expect(indexTicks(7, 5)).toEqual([1, 3, 5, 7]);
    expect(indexTicks(12, 5)).toEqual([1, 4, 7, 10]);
  });
  it("labels every index when they fit", () => {
    expect(indexTicks(7, 8)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it("drops duplicates on short ranges", () => {
    expect(indexTicks(2, 5)).toEqual([1, 2]);
  });
  it("returns one tick when there is a single index", () => {
    expect(indexTicks(1, 5)).toEqual([1]);
  });
});
