import { describe, expect, it } from "vitest";
import {
  agoLabel,
  dateInputLabel,
  fullDate,
  inDaysLabel,
  longDay,
  monthLabel,
  monthName,
  shortDate,
  weekday,
} from "./dates.ts";

describe("labels", () => {
  it("labels days until", () => {
    expect(inDaysLabel("2030-12-10", "2030-12-10")).toBe("today");
    expect(inDaysLabel("2030-12-11", "2030-12-10")).toBe("in 1 day");
    expect(inDaysLabel("2030-12-13", "2030-12-10")).toBe("in 3 days");
    expect(inDaysLabel("2030-12-08", "2030-12-10")).toBe("2 days ago");
  });
  it("formats dates", () => {
    expect(shortDate("2030-12-09")).toBe("Dec 9");
    expect(monthLabel("2030-12")).toBe("Dec 2030");
    expect(longDay("2030-12-09")).toBe("Mon, Dec 9");
    expect(weekday("2030-12-01")).toBe(0);
    expect(fullDate("2030-12-08")).toBe("Sun, Dec 8, 2030");
    expect(dateInputLabel("2031-03-15")).toBe("Mar 15, 2031");
  });
  it("labels how long ago", () => {
    const now = Date.parse("2030-12-10T08:00:00Z");
    expect(agoLabel("2030-12-10T07:46:00Z", now)).toBe("14 min ago");
    expect(agoLabel("2030-12-10T05:00:00Z", now)).toBe("3 h ago");
    expect(agoLabel("2030-12-05T08:00:00Z", now)).toBe("5 days ago");
  });
});

describe("monthName", () => {
  it("gives the same name on repeat calls for each month", () => {
    const names = Array.from({ length: 12 }, (_, i) =>
      monthName(`2030-${String(i + 1).padStart(2, "0")}`),
    );
    expect(names[0]).toBe("January");
    expect(names[11]).toBe("December");
    expect(names.map((_, i) => monthName(`2030-${String(i + 1).padStart(2, "0")}`))).toEqual(names);
  });
});
