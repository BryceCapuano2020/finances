import { describe, expect, it } from "vitest";
import {
  apportionShown,
  differenceCents,
  ratePercent,
  shownCents,
  sumCents,
  totalShownCents,
} from "./rounding.ts";

describe("row rounding", () => {
  it.each([
    [-250, -300],
    [-149, -100],
    [-150, -200],
    [2499, 2500],
    [0, 0],
  ])("%i cents shows as %i", (cents, shown) => {
    expect(shownCents(cents)).toBe(shown);
  });

  it("keeps exact cents when whole dollars are off", () => {
    expect(shownCents(-149, false)).toBe(-149);
  });

  it("rounds a total of its exact sum once", () => {
    expect(totalShownCents([-250, -149, -150])).toBe(-500);
    expect([-250, -149, -150].map((c) => shownCents(c))).toEqual([-300, -100, -200]);
  });

  it("subtracts the two shown figures so the arithmetic is visible", () => {
    expect(differenceCents(1049, 551)).toBe(400);
    expect(differenceCents(6830, 6420)).toBe(shownCents(6830) - shownCents(6420));
    expect(differenceCents(2249, 2049)).toBe(200);
  });

  it("keeps exact cents in a difference when whole dollars are off", () => {
    expect(differenceCents(1049, 551, false)).toBe(498);
  });

  it("rounds the saving rate once from exact cents", () => {
    expect(ratePercent(1249, 10000)).toBe(12);
    expect(ratePercent(1250, 10000)).toBe(13);
    expect(ratePercent(5, 0)).toBeNull();
    expect(ratePercent(-30000, 10000)).toBe(-100);
  });
});

describe("apportionShown", () => {
  it("makes rows add up to the once-rounded total", () => {
    const rows = [1250, 1250];
    const shown = apportionShown(rows);
    expect(sumCents(shown)).toBe(totalShownCents(rows));
    expect(shown).toEqual([1300, 1200]);
  });

  it("breaks ties by position", () => {
    expect(apportionShown([50, 50, 50, 50])).toEqual([100, 100, 0, 0]);
  });

  it("gives the extra dollar to the largest remainder", () => {
    expect(apportionShown([133, 167, 100])).toEqual([100, 200, 100]);
    expect(apportionShown([1010, 1090, 1000])).toEqual([1000, 1100, 1000]);
  });

  it("handles negative rows and mixed signs", () => {
    const rows = [-1250, -1250, 300];
    const shown = apportionShown(rows);
    expect(sumCents(shown)).toBe(totalShownCents(rows));
    expect(shown.every((c) => c % 100 === 0)).toBe(true);
  });

  it("keeps zero rows at zero when the total is exact", () => {
    expect(apportionShown([0, 200, 0])).toEqual([0, 200, 0]);
  });

  it("returns exact cents when whole dollars are off", () => {
    expect(apportionShown([1250, 1250], false)).toEqual([1250, 1250]);
  });

  it("adds up for many awkward rows", () => {
    for (let n = 1; n < 40; n++) {
      const rows = Array.from({ length: n }, (_, i) => ((i * 37 + n * 11) % 400) - 150);
      const shown = apportionShown(rows);
      expect(sumCents(shown)).toBe(totalShownCents(rows));
      for (const [i, c] of shown.entries()) {
        expect(Math.abs(c - (rows[i] ?? 0))).toBeLessThan(100);
      }
    }
  });
});
