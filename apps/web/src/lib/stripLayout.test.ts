import { yearStrip } from "@finances/core";
import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../fixtures.ts";
import { stripLayout } from "./stripLayout.ts";

const layout = stripLayout(yearStrip(demoSnapshot(), 2026, "2026-06-15"));

describe("stripLayout", () => {
  it("puts Thursday January 1 2026 in the fourth row of the first column", () => {
    expect(layout.cells[0]).toMatchObject({ col: 0, row: 3 });
    expect(layout.cells[4]).toMatchObject({ col: 1, row: 0 });
    expect(layout.cells[4]?.day.date).toBe("2026-01-05");
  });
  it("counts weeks as columns", () => {
    expect(layout.columns).toBe(53);
    expect(layout.columnDates).toHaveLength(53);
    expect(layout.columnDates[1]).toBe("2026-01-05");
  });
  it("marks where each month starts", () => {
    expect(layout.monthStarts).toHaveLength(12);
    expect(layout.monthStarts[0]).toEqual({ month: "2026-01", col: 0 });
    expect(layout.monthStarts[1]).toEqual({ month: "2026-02", col: 4 });
  });
});
