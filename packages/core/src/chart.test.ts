import { describe, expect, it } from "vitest";
import { countUpCents, fraction, peakCents, valueAxis } from "./chart.ts";

describe("peakCents", () => {
  it("is 1 for no values", () => expect(peakCents([])).toBe(1));
  it("is the largest value", () => expect(peakCents([12_000, 30_000, 8_000])).toBe(30_000));
  it("is 1 when nothing is above zero", () => expect(peakCents([0, -500])).toBe(1));
});

describe("fraction", () => {
  it("divides by the peak", () => expect(fraction(15_000, 30_000)).toBe(0.5));
  it("is 0 for a zero peak", () => expect(fraction(5_000, 0)).toBe(0));
});

describe("countUpCents", () => {
  it.each([
    [0, 0],
    [0.5, 8_750],
    [1, 10_000],
  ])("at t %s", (t, cents) => expect(countUpCents(10_000, t)).toBe(cents));
});

describe("valueAxis", () => {
  it("anchors at zero", () => {
    const axis = valueAxis([-20_000, 90_000], { zero: true });
    expect([axis.lo, axis.hi, axis.step]).toEqual([-50_000, 100_000, 50_000]);
    expect(axis.ticks).toEqual([-50_000, 0, 50_000, 100_000]);
  });

  it("pads 15% when not anchored", () => {
    const axis = valueAxis([100_000, 200_000]);
    expect([axis.lo, axis.hi]).toEqual([85_000, 215_000]);
    expect(axis.step).toBe(50_000);
    expect(axis.ticks).toEqual([100_000, 150_000, 200_000]);
  });

  it("pads a flat series by 1%", () => {
    const axis = valueAxis([50_000, 50_000]);
    expect([axis.lo, axis.hi]).toEqual([49_500, 50_500]);
  });

  it("pads a flat zero series by 1 cent", () => {
    const axis = valueAxis([0, 0]);
    expect([axis.lo, axis.hi]).toEqual([-1, 1]);
  });

  it("falls back to 0 to 1 for no values", () => {
    const axis = valueAxis([]);
    expect([axis.lo, axis.hi]).toEqual([0, 1]);
  });

  it("positions lo at 0 and hi at 1", () => {
    const axis = valueAxis([100_000, 200_000]);
    expect(axis.position(axis.lo)).toBe(0);
    expect(axis.position(axis.hi)).toBe(1);
    expect(axis.position(150_000)).toBeCloseTo(0.5);
  });
});
