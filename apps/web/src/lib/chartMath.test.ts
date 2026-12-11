import { describe, expect, it } from "vitest";
import { paddedExtent } from "./chartMath.ts";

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
