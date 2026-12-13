import { periodOf } from "@finances/core";
import { describe, expect, it } from "vitest";
import { budgetMonth, monthOnly, periodLabel, periodThrough, withKind } from "./periodView.ts";

describe("periodLabel", () => {
  it("names each kind", () => {
    expect(periodLabel(periodOf("day", "2030-12-09"))).toBe("Mon, Dec 9, 2030");
    expect(periodLabel(periodOf("week", "2030-12-10"))).toBe("Dec 9 to Dec 15, 2030");
    expect(periodLabel(periodOf("month", "2030-12-10"))).toBe("December 2030");
    expect(periodLabel(periodOf("year", "2030-12-10"))).toBe("2030");
  });
  it("names both years when a week crosses New Year", () => {
    expect(periodLabel(periodOf("week", "2030-12-31"))).toBe("Dec 30, 2030 to Jan 5, 2031");
  });
});

describe("withKind", () => {
  it("keeps today when the period holds it", () => {
    expect(withKind(periodOf("month", "2030-12-10"), "day", "2030-12-10").start).toBe("2030-12-10");
    expect(withKind(periodOf("month", "2030-12-10"), "week", "2030-12-10").start).toBe(
      "2030-12-09",
    );
  });
  it("starts from the period start when today is elsewhere", () => {
    expect(withKind(periodOf("month", "2030-10-20"), "day", "2030-12-10").start).toBe("2030-10-01");
    expect(withKind(periodOf("month", "2030-10-20"), "year", "2030-12-10").start).toBe(
      "2030-01-01",
    );
  });
});

describe("budgetMonth", () => {
  it("uses the month holding most of a week", () => {
    expect(budgetMonth(periodOf("week", "2030-12-31"))).toBe("2031-01");
    expect(budgetMonth(periodOf("week", "2030-12-02"))).toBe("2030-12");
    expect(budgetMonth(periodOf("year", "2030-12-31"))).toBe("2030-01");
  });
});

describe("monthOnly", () => {
  const today = "2030-12-10";
  it("keeps a month", () => {
    expect(monthOnly(periodOf("month", "2030-11-20"), today)).toEqual(
      periodOf("month", "2030-11-01"),
    );
  });
  it("opens the month holding a day or a week", () => {
    expect(monthOnly(periodOf("day", "2030-11-20"), today).start).toBe("2030-11-01");
    expect(monthOnly(periodOf("week", "2030-11-25"), today).start).toBe("2030-11-01");
    expect(monthOnly(periodOf("week", "2030-12-31"), today).start).toBe("2031-01-01");
  });
  it("opens the current month for the current year, else the last or first month", () => {
    expect(monthOnly(periodOf("year", "2030-03-01"), today).start).toBe("2030-12-01");
    expect(monthOnly(periodOf("year", "2029-03-01"), today).start).toBe("2029-12-01");
    expect(monthOnly(periodOf("year", "2031-03-01"), today).start).toBe("2031-01-01");
    expect(monthOnly(periodOf("year", "2030-03-01"), "2030-05-09").start).toBe("2030-05-01");
  });
});

describe("periodThrough", () => {
  it("is today inside the period, else the nearest end", () => {
    const month = periodOf("month", "2030-11-15");
    expect(periodThrough(month, "2030-12-10")).toBe("2030-11-30");
    expect(periodThrough(month, "2030-11-20")).toBe("2030-11-20");
    expect(periodThrough(month, "2030-10-20")).toBe("2030-11-01");
  });
});
