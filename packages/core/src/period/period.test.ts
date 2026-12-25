import { describe, expect, it } from "vitest";
import { historyStart } from "../agent/usual.ts";
import { addDays, addMonths, monthOf } from "../dates.ts";
import type { Snapshot } from "../domain.ts";
import {
  clampPeriod,
  parsePeriod,
  periodContains,
  periodLimits,
  periodOf,
  periodParam,
  shiftPeriod,
  stepAllowed,
} from "./period.ts";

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

describe("period limits", () => {
  const snapshot = {
    transactions: [{ date: "2030-03-17" }, { date: "2030-08-02" }],
  } as unknown as Snapshot;
  const limits = periodLimits(snapshot, "2030-12-10");

  it("runs from the first data month through next month", () => {
    expect(limits).toEqual({ first: "2030-03-01", last: "2031-01-31" });
  });

  it("clamps periods outside the range to the nearest allowed one", () => {
    expect(clampPeriod(periodOf("month", "2029-06-15"), limits)).toEqual(
      periodOf("month", "2030-03-01"),
    );
    expect(clampPeriod(periodOf("month", "2031-05-15"), limits)).toEqual(
      periodOf("month", "2031-01-31"),
    );
    expect(clampPeriod(periodOf("day", "2031-05-15"), limits)).toEqual(
      periodOf("day", "2031-01-31"),
    );
    expect(clampPeriod(periodOf("month", "2030-07-01"), limits)).toEqual(
      periodOf("month", "2030-07-01"),
    );
  });

  it("allows steps inside the range only", () => {
    expect(stepAllowed(periodOf("month", "2030-03-20"), -1, limits)).toBe(false);
    expect(stepAllowed(periodOf("month", "2030-04-20"), -1, limits)).toBe(true);
    expect(stepAllowed(periodOf("month", "2030-12-10"), 1, limits)).toBe(true);
    expect(stepAllowed(periodOf("month", "2031-01-10"), 1, limits)).toBe(false);
    expect(stepAllowed(periodOf("day", "2030-03-01"), -1, limits)).toBe(false);
    expect(stepAllowed(periodOf("week", "2030-03-04"), -1, limits)).toBe(true);
    expect(stepAllowed(periodOf("week", "2030-02-25"), -1, limits)).toBe(false);
    expect(stepAllowed(periodOf("year", "2030-06-01"), -1, limits)).toBe(false);
    expect(stepAllowed(periodOf("year", "2030-06-01"), 1, limits)).toBe(true);
  });
});

describe("the loaded rows", () => {
  it("start twelve months before the running month, so the running year's card is whole", () => {
    for (let date = "2027-01-01"; date <= "2028-12-31"; date = addDays(date, 1)) {
      const twelveBack = `${addMonths(monthOf(date), -12)}-01`;
      const january = `${date.slice(0, 4)}-01-01`;
      expect(
        historyStart(date),
        `On ${date} the loaded rows start late. needsHistory takes it that the running year is loaded from January 1, so its year card would be wrong without saying so.`,
      ).toBe(twelveBack);
      expect(historyStart(date) <= january).toBe(true);
    }
  });
});
