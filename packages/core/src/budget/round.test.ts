import { describe, expect, it } from "vitest";
import { roundedToDollars } from "./round.ts";

describe("roundedToDollars", () => {
  it("rounds each row to whole dollars so the rows add up to the rounded total", () => {
    const rows = [43633, 26888, 6346, 25912, 2500];
    const shown = roundedToDollars(rows);
    expect(shown).toEqual([43600, 26900, 6400, 25900, 2500]);
    expect(shown.reduce((a, b) => a + b, 0)).toBe(
      Math.round(rows.reduce((a, b) => a + b, 0) / 100) * 100,
    );
  });

  it("matches plain rounding when the rows already agree with the total", () => {
    expect(roundedToDollars([1000, 2050, 300])).toEqual([1000, 2100, 300]);
  });

  it("gives the extra dollar to the first row when the remainders tie", () => {
    expect(roundedToDollars([150, 150])).toEqual([200, 100]);
  });

  it("handles negative rows and an empty list", () => {
    expect(roundedToDollars([-10040, -5060])).toEqual([-10000, -5100]);
    expect(roundedToDollars([])).toEqual([]);
  });
});
