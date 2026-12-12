import { describe, expect, it } from "vitest";
import { gapSegments } from "./gapSegments.ts";

const pts = (ys: number[]) => ys.map((y, x) => ({ x, y }));

describe("gapSegments", () => {
  it("splits at each crossing and tones by direction", () => {
    const actual = pts([4, 2, 6, 8, 2]);
    const usual = pts([5, 5, 5, 5, 5]);
    const segments = gapSegments(actual, usual);
    expect(segments.map((s) => s.tone)).toEqual(["neg", "pos", "neg"]);
    const [first, second, third] = segments;
    expect(first?.upper).toEqual([...pts([4, 2]), { x: 1.75, y: 5 }]);
    expect(first?.lower.at(-1)).toEqual({ x: 1.75, y: 5 });
    expect(second?.upper).toEqual([
      { x: 1.75, y: 5 },
      { x: 2, y: 6 },
      { x: 3, y: 8 },
      { x: 3.5, y: 5 },
    ]);
    expect(third?.upper).toEqual([
      { x: 3.5, y: 5 },
      { x: 4, y: 2 },
    ]);
  });
  it("returns nothing for fewer than two points", () => {
    expect(gapSegments(pts([1]), pts([2]))).toEqual([]);
  });
});
