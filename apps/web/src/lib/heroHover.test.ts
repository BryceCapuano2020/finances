import { periodOf } from "@finances/core";
import { describe, expect, it } from "vitest";
import { hoverIndex, hoverLabel, stepIndex, tickLabel } from "./heroHover.ts";

describe("hoverIndex", () => {
  it("snaps to the nearest day and stays within spent days", () => {
    expect(hoverIndex(0.5, 31, 10)).toBe(10);
    expect(hoverIndex(0.1, 31, 10)).toBe(3);
    expect(hoverIndex(0, 31, 10)).toBe(1);
  });
});

describe("stepIndex", () => {
  it("steps from today and clamps", () => {
    expect(stepIndex(null, -1, 10)).toBe(9);
    expect(stepIndex(10, 1, 10)).toBe(10);
    expect(stepIndex(1, -1, 10)).toBe(1);
  });
});

describe("hoverLabel", () => {
  it("names the day of the month and the month of a year", () => {
    expect(hoverLabel(periodOf("month", "2030-11-15"), 3)).toBe("Sun, Nov 3");
    expect(hoverLabel(periodOf("year", "2030-06-15"), 6)).toBe("Jun 2030");
  });
});

describe("tickLabel", () => {
  it("names the day of a month and the bare month of a year", () => {
    expect(tickLabel(periodOf("month", "2030-11-15"), 8)).toBe("Nov 8");
    expect(tickLabel(periodOf("year", "2030-06-15"), 6)).toBe("Jun");
  });
});
