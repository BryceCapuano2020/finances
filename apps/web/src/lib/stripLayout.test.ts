import { periodOf, yearStrip } from "@finances/core";
import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../fixtures.ts";
import { stripDisabled, stripLayout, stripYear } from "./stripLayout.ts";

const layout = stripLayout(yearStrip(demoSnapshot(), 2026, "2026-06-15"));

describe("stripLayout", () => {
  it("puts Thursday January 1 2026 in the fourth row of the first column", () => {
    expect(layout.cells[0]).toMatchObject({ col: 0, row: 3 });
    expect(layout.cells[4]).toMatchObject({ col: 1, row: 0 });
    expect(layout.cells[4]?.day.date).toBe("2026-01-05");
  });
  it("counts weeks as columns", () => {
    expect(layout.columns).toBe(53);
  });
  it("marks where each month starts", () => {
    expect(layout.monthStarts).toHaveLength(12);
    expect(layout.monthStarts[0]).toEqual({ month: "2026-01", col: 0 });
    expect(layout.monthStarts[1]).toEqual({ month: "2026-02", col: 4 });
  });
});

describe("stripYear", () => {
  it("keeps the shown year while the period touches it", () => {
    expect(stripYear(periodOf("week", "2030-01-01"), 2030)).toBe(2030);
    expect(stripYear(periodOf("week", "2030-12-31"), 2030)).toBe(2030);
    expect(stripYear(periodOf("month", "2030-06-01"), 2030)).toBe(2030);
  });
  it("follows a period that leaves the shown year", () => {
    expect(stripYear(periodOf("month", "2029-12-01"), 2030)).toBe(2029);
    expect(stripYear(periodOf("year", "2031-01-01"), 2030)).toBe(2031);
  });
});

describe("stripDisabled", () => {
  it("disables days outside the limits", () => {
    const limits = { first: "2030-03-01", last: "2030-12-31" };
    expect(stripDisabled("2030-02-28", limits)).toBe(true);
    expect(stripDisabled("2030-03-01", limits)).toBe(false);
    expect(stripDisabled("2031-01-01", limits)).toBe(true);
  });
});
