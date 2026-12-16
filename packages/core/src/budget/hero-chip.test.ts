import { describe, expect, it } from "vitest";
import { changeChip, landedCurve } from "./hero.ts";

describe("changeChip", () => {
  const rows: [string, number, number | undefined, ReturnType<typeof changeChip>][] = [
    [
      "under usual points down in green",
      -67_100,
      undefined,
      { arrow: "down", cents: 67_100, tone: "pos" },
    ],
    [
      "over usual points up in plain ink",
      16_800,
      undefined,
      { arrow: "up", cents: 16_800, tone: "neutral" },
    ],
    ["hides a gap that rounds to $0", 49, undefined, null],
    ["hides a small saving that rounds to $0", -49, undefined, null],
    ["shows a gap that rounds to $1", 50, undefined, { arrow: "up", cents: 50, tone: "neutral" }],
    ["hides no gap", 0, undefined, null],
    [
      "stays neutral under $25 of usual",
      -2_000,
      10_000,
      { arrow: "down", cents: 2_000, tone: "neutral" },
    ],
    ["turns green past $25 of usual", -3_000, 10_000, { arrow: "down", cents: 3_000, tone: "pos" }],
    [
      "stays neutral within 15% of usual",
      -14_000,
      100_000,
      { arrow: "down", cents: 14_000, tone: "neutral" },
    ],
    [
      "turns green past 15% of usual",
      -16_000,
      100_000,
      { arrow: "down", cents: 16_000, tone: "pos" },
    ],
    [
      "keeps an overspend neutral past 15%",
      16_000,
      100_000,
      { arrow: "up", cents: 16_000, tone: "neutral" },
    ],
  ];
  it.each(rows)("%s", (_name, delta, usual, chip) => {
    expect(changeChip(delta, usual)).toEqual(chip);
  });
});

describe("landedCurve", () => {
  it("moves the end of a projection to the projected total and keeps the start", () => {
    expect(landedCurve([100, 150, 200], 300)).toEqual([100, 200, 300]);
  });

  it("leaves a curve that already lands alone", () => {
    expect(landedCurve([100, 150, 200], 200)).toEqual([100, 150, 200]);
  });

  it("spreads the shift in whole cents", () => {
    expect(landedCurve([0, 0, 0, 0], 100)).toEqual([0, 33, 67, 100]);
  });

  it("moves a one point curve straight to the end", () => {
    expect(landedCurve([500], 800)).toEqual([500]);
    expect(landedCurve([], 800)).toEqual([]);
  });
});
