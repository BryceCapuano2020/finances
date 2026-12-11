import { describe, expect, it } from "vitest";
import { dateTicks, nearestIndex, paddedExtent } from "./chartMath.ts";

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

describe("nearestIndex", () => {
  it("maps an x fraction to a point", () => {
    expect(nearestIndex(0, 5)).toBe(0);
    expect(nearestIndex(1, 5)).toBe(4);
    expect(nearestIndex(0.5, 5)).toBe(2);
    expect(nearestIndex(-1, 5)).toBe(0);
    expect(nearestIndex(2, 5)).toBe(4);
    expect(nearestIndex(0.5, 1)).toBe(0);
  });
});

describe("dateTicks", () => {
  it("picks evenly spaced indexes including both ends", () => {
    expect(dateTicks(11, 3)).toEqual([0, 5, 10]);
    expect(dateTicks(2, 5)).toEqual([0, 1]);
    expect(dateTicks(1, 3)).toEqual([0]);
    expect(dateTicks(0, 3)).toEqual([]);
  });
});
