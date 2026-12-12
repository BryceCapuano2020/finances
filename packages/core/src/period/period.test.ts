import { describe, expect, it } from "vitest";
import { parsePeriod, periodContains, periodOf, periodParam, shiftPeriod } from "./period.ts";

describe("periodOf", () => {
  it("covers one day", () => {
    expect(periodOf("day", "2026-12-12")).toEqual({
      kind: "day",
      start: "2026-12-12",
      end: "2026-12-12",
    });
  });

  it("starts weeks on Monday and ends them on Sunday", () => {
    expect(periodOf("week", "2026-12-12")).toMatchObject({
      start: "2026-12-07",
      end: "2026-12-13",
    });
    expect(periodOf("week", "2026-12-07")).toMatchObject({ start: "2026-12-07" });
    expect(periodOf("week", "2026-12-13")).toMatchObject({ start: "2026-12-07" });
    expect(periodOf("week", "2027-01-01")).toMatchObject({
      start: "2026-12-28",
      end: "2027-01-03",
    });
  });

  it("covers a month and a year", () => {
    expect(periodOf("month", "2028-02-10")).toMatchObject({
      start: "2028-02-01",
      end: "2028-02-29",
    });
    expect(periodOf("year", "2026-06-30")).toMatchObject({
      start: "2026-01-01",
      end: "2026-12-31",
    });
  });
});

describe("shiftPeriod", () => {
  it("moves by whole periods", () => {
    expect(shiftPeriod(periodOf("day", "2026-03-01"), -1).start).toBe("2026-02-28");
    expect(shiftPeriod(periodOf("week", "2026-12-12"), 1).start).toBe("2026-12-14");
    expect(shiftPeriod(periodOf("month", "2026-12-12"), 1)).toMatchObject({
      start: "2027-01-01",
      end: "2027-01-31",
    });
    expect(shiftPeriod(periodOf("month", "2026-03-31"), -1)).toMatchObject({
      start: "2026-02-01",
      end: "2026-02-28",
    });
    expect(shiftPeriod(periodOf("year", "2026-12-12"), -2)).toMatchObject({
      start: "2024-01-01",
      end: "2024-12-31",
    });
  });
});

describe("periodParam and parsePeriod", () => {
  it("round trips", () => {
    const period = periodOf("month", "2026-12-12");
    expect(periodParam(period)).toBe("month:2026-12-01");
    expect(parsePeriod("month:2026-12-01", "2026-01-05")).toEqual(period);
    expect(parsePeriod(periodParam(periodOf("week", "2026-12-12")), "2026-01-05").kind).toBe(
      "week",
    );
  });

  it("snaps a mid-period date to the period", () => {
    expect(parsePeriod("month:2026-12-15", "2026-01-05").start).toBe("2026-12-01");
  });

  it("falls back to the month of today", () => {
    const fallback = periodOf("month", "2026-12-12");
    for (const bad of [
      null,
      "",
      "month",
      "decade:2026-12-01",
      "month:2026-13-01",
      "month:2026-02-30",
      "month:x",
    ])
      expect(parsePeriod(bad, "2026-12-12")).toEqual(fallback);
  });
});

describe("periodContains", () => {
  it("includes both ends", () => {
    const week = periodOf("week", "2026-12-12");
    expect(periodContains(week, "2026-12-07")).toBe(true);
    expect(periodContains(week, "2026-12-13")).toBe(true);
    expect(periodContains(week, "2026-12-14")).toBe(false);
    expect(periodContains(week, "2026-12-06")).toBe(false);
  });
});
