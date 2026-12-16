import { expect, test } from "vitest";
import { rowCapUse } from "./row-cap.ts";

test.each([
  { rows: 1240, cap: 5000, percent: 25, hot: false },
  { rows: 4500, cap: 5000, percent: 90, hot: true },
  { rows: 0, cap: 0, percent: 100, hot: true },
  { rows: 6000, cap: 5000, percent: 100, hot: true },
])("$rows rows of a $cap cap use $percent%", ({ rows, cap, percent, hot }) => {
  expect(rowCapUse(rows, cap)).toEqual({ percent, hot });
});

test("rounds to whole percent and turns hot at 90", () => {
  expect(rowCapUse(4474, 5000)).toEqual({ percent: 89, hot: false });
  expect(rowCapUse(4475, 5000)).toEqual({ percent: 90, hot: true });
});
