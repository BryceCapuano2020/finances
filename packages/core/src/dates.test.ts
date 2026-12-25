import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  dayNumber,
  daysBetween,
  isIsoMonth,
  isRangeInOrder,
  longDay,
  monthEnd,
  monthOf,
  todayIso,
} from "./dates.ts";

it("adds days across month and year edges", () => {
  expect(addDays("2030-12-31", 1)).toBe("2031-01-01");
  expect(addDays("2030-03-01", -1)).toBe("2030-02-28");
});

it("counts days between dates", () => {
  expect(daysBetween("2030-01-01", "2030-02-01")).toBe(31);
  expect(daysBetween("2030-02-01", "2030-01-01")).toBe(-31);
});

it("shifts months across years", () => {
  expect(addMonths("2030-11", 3)).toBe("2031-02");
  expect(addMonths("2030-01", -1)).toBe("2029-12");
});

it("knows the real last day of a month", () => {
  expect(monthEnd("2030-02")).toBe("2030-02-28");
  expect(monthEnd("2032-02")).toBe("2032-02-29");
  expect(monthEnd("2030-04")).toBe("2030-04-30");
});

it("takes the month and today in UTC", () => {
  expect(monthOf("2030-07-15")).toBe("2030-07");
  expect(todayIso(new Date("2030-07-15T23:59:00Z"))).toBe("2030-07-15");
});

it("takes today in a given time zone", () => {
  const evening = new Date("2030-07-01T03:30:00Z");
  expect(todayIso(evening, "America/Los_Angeles")).toBe("2030-06-30");
  expect(todayIso(evening, "UTC")).toBe("2030-07-01");
});

it("accepts only real months", () => {
  expect(isIsoMonth("2030-12")).toBe(true);
  expect(isIsoMonth("2030-13")).toBe(false);
  expect(isIsoMonth("2030-00")).toBe(false);
  expect(isIsoMonth("")).toBe(false);
  expect(isIsoMonth("2030-1")).toBe(false);
});

it("does not throw on an impossible date", () => {
  expect(() => addDays("2030-13-01", 1)).not.toThrow();
});

it("checks a date range is in order", () => {
  expect(isRangeInOrder("2030-01-01", "2030-01-01")).toBe(true);
  expect(isRangeInOrder("2030-01-02", "2030-01-01")).toBe(false);
  expect(isRangeInOrder(undefined, "2030-01-01")).toBe(true);
  expect(isRangeInOrder("2030-01-01", "")).toBe(true);
});

const DAY_MS = 86_400_000;
const parsed = (date: string) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
const printed = (ms: number) => (Number.isNaN(ms) ? "" : new Date(ms).toISOString().slice(0, 10));

const BASE = "2000-01-01";
const CENTURIES = Array.from({ length: 14 }, (_, i) => 1000 + i * 100);

it.each(CENTURIES)(
  "steps and counts days exactly like the Date parser for every day of the century from %i",
  (from) => {
    const base = parsed(BASE);
    const end = Date.UTC(from + 100, 0, 1);
    const misses: string[] = [];
    let ms = Date.UTC(from, 0, 1);
    let day = printed(ms);
    while (ms < end) {
      const next = printed(ms + DAY_MS);
      if (addDays(day, 1) !== next) misses.push(`add ${day}`);
      if (daysBetween(BASE, day) !== Math.round((ms - base) / DAY_MS))
        misses.push(`between ${day}`);
      ms += DAY_MS;
      day = next;
    }
    expect(misses).toEqual([]);
  },
);

it("treats odd dates exactly like the Date parser", () => {
  const odd = [
    "",
    "2024-02-30",
    "2023-02-29",
    "2024-02-29",
    "2024-04-31",
    "2024-13-01",
    "2024-00-10",
    "2024-1-01",
    "2024-01-1",
    "2024-01- 1",
    " 2024-01-01",
    "2024-01-01T12:00:00Z",
    "0000-01-01",
    "0099-06-15",
    "9999-12-31",
    "abcd-ef-gh",
  ];
  for (const day of odd) {
    expect(addDays(day, 0), day).toBe(printed(parsed(day)));
    expect(daysBetween(day, day), day).toBe(Math.round((parsed(day) - parsed(day)) / DAY_MS));
  }
});

it("numbers days so that neighbours differ by one", () => {
  expect(dayNumber("1970-01-01")).toBe(0);
  expect(dayNumber("2030-03-01") - dayNumber("2030-02-28")).toBe(1);
  expect(dayNumber("2030-03-01T12:00:00Z")).toBe(dayNumber("2030-03-01"));
  expect(dayNumber("2030-03-05") - dayNumber("2030-02-03")).toBe(
    daysBetween("2030-02-03", "2030-03-05"),
  );
});

describe("longDay", () => {
  it("names the weekday and leaves this year out", () => {
    expect(longDay("2031-10-03", "2031-12-31")).toBe("Fri, Oct 3");
  });

  it("shows the year of any other year, December seen in January included", () => {
    expect(longDay("2030-10-03", "2031-06-01")).toBe("Thu, Oct 3, 2030");
    expect(longDay("2030-12-31", "2031-01-01")).toBe("Tue, Dec 31, 2030");
    expect(longDay("2032-01-01", "2031-12-31")).toBe("Thu, Jan 1, 2032");
  });
});
