import { describe, expect, it } from "vitest";
import { gapAreas } from "./gap-areas.ts";

const at = (...ys: number[]) => ys.map((y, x) => ({ x, y }));

describe("gapAreas", () => {
  it("is under where the line sits below the comparison on the chart", () => {
    expect(gapAreas(at(8, 6), at(4, 2))).toEqual([
      {
        under: true,
        points: [
          { x: 0, y: 8 },
          { x: 1, y: 6 },
          { x: 1, y: 2 },
          { x: 0, y: 4 },
        ],
      },
    ]);
  });

  it("splits where the two lines cross", () => {
    expect(gapAreas(at(8, 2), at(4, 6))).toEqual([
      {
        under: true,
        points: [
          { x: 0, y: 8 },
          { x: 0.5, y: 5 },
          { x: 0, y: 4 },
        ],
      },
      {
        under: false,
        points: [
          { x: 0.5, y: 5 },
          { x: 1, y: 2 },
          { x: 1, y: 6 },
        ],
      },
    ]);
  });

  it("starts and ends areas where the lines touch", () => {
    const areas = gapAreas(at(5, 5, 7, 5, 3), at(5, 5, 5, 5, 5));
    const spans = areas.map(({ under, points }) => {
      const xs = points.map((p) => p.x);
      return [under, Math.min(...xs), Math.max(...xs)];
    });
    expect(spans).toEqual([
      [true, 1, 3],
      [false, 3, 4],
    ]);
  });

  it("stops at the shorter line and draws nothing without two points of each", () => {
    expect(gapAreas(at(8), at(4, 2))).toEqual([]);
    expect(gapAreas(at(8, 6), [])).toEqual([]);
    expect(gapAreas(at(8, 6, 1), at(4, 2))[0]?.points).toHaveLength(4);
    expect(gapAreas(at(4, 4), at(4, 4))).toEqual([]);
  });
});
