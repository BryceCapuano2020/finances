import { periodOf } from "@finances/core";
import { describe, expect, it } from "vitest";
import { firstDataIndex, hoverIndex, hoverLabel, keyStep, tickLabel } from "./heroHover.ts";

describe("hoverIndex", () => {
  it("snaps to the nearest day across the whole period", () => {
    expect(hoverIndex(0.5, 31)).toBe(15);
    expect(hoverIndex(1, 31)).toBe(30);
    expect(hoverIndex(0, 31)).toBe(1);
  });
  it("starts at the first day with data", () => {
    expect(hoverIndex(0, 31, 10)).toBe(10);
    expect(hoverIndex(0.5, 31, 10)).toBe(15);
  });
});

describe("firstDataIndex", () => {
  it("is the first day on or after the history start", () => {
    const month = periodOf("month", "2029-12-15");
    expect(firstDataIndex(month, "2029-12-10")).toBe(10);
    expect(firstDataIndex(month, "2029-11-01")).toBe(1);
  });
  it("is the first month for a year", () => {
    const year = periodOf("year", "2029-06-01");
    expect(firstDataIndex(year, "2029-04-12")).toBe(4);
    expect(firstDataIndex(year, "2028-04-12")).toBe(1);
  });
});

describe("hoverLabel", () => {
  it("names the day of the month and the month of a year", () => {
    expect(hoverLabel(periodOf("month", "2030-11-15"), 3, "2030-12-31")).toBe("Sun, Nov 3");
    expect(hoverLabel(periodOf("year", "2030-06-15"), 6, "2030-12-31")).toBe("Jun 2030");
  });
});

describe("tickLabel", () => {
  it("names the day of a month and the bare month of a year", () => {
    expect(tickLabel(periodOf("month", "2030-11-15"), 8)).toBe("Nov 8");
    expect(tickLabel(periodOf("year", "2030-06-15"), 6)).toBe("Jun");
  });
});

describe("keyStep", () => {
  it("jumps to the ends and by a week", () => {
    expect(keyStep("Home", 5, 31)).toBe(1);
    expect(keyStep("End", 5, 31)).toBe(31);
    expect(keyStep("PageUp", 20, 31)).toBe(27);
    expect(keyStep("PageDown", 20, 31)).toBe(13);
    expect(keyStep("PageUp", 30, 31)).toBe(31);
    expect(keyStep("ArrowLeft", 5, 31)).toBe(4);
    expect(keyStep("ArrowRight", 31, 31)).toBe(31);
    expect(keyStep("ArrowUp", 5, 31)).toBe(6);
    expect(keyStep("ArrowDown", 5, 31)).toBe(4);
    expect(keyStep("a", 5, 31)).toBeNull();
  });
});
