import { describe, expect, it } from "vitest";
import { monthEndLine } from "./wealthLine.ts";

describe("monthEndLine", () => {
  const series = [
    { date: "2026-10-31", cents: 100 },
    { date: "2026-11-20", cents: 150 },
    { date: "2026-12-05", cents: 200 },
  ];
  it("takes the last point on or before each month end, ending today", () => {
    const line = monthEndLine(series, "2026-12-12");
    expect(line).toHaveLength(12);
    expect(line.at(-1)).toBe(200);
    expect(line.at(-2)).toBe(150);
    expect(line.at(-3)).toBe(100);
    expect(line[0]).toBe(100);
  });
  it("is empty without points", () => {
    expect(monthEndLine([], "2026-12-12")).toEqual([]);
  });
});
