import { describe, expect, it } from "vitest";
import { differenceCents, ratePercent, shownCents, totalShownCents } from "./rounding.ts";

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

  it("subtracts exact cents and rounds once", () => {
    expect(differenceCents(1049, 551)).toBe(500);
    expect(shownCents(1049) - shownCents(551)).toBe(400);
  });

  it("rounds the saving rate once from exact cents", () => {
    expect(ratePercent(1249, 10000)).toBe(12);
    expect(ratePercent(1250, 10000)).toBe(13);
    expect(ratePercent(5, 0)).toBeNull();
    expect(ratePercent(-30000, 10000)).toBe(-100);
  });
});
