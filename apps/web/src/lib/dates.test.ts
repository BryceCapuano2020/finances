import { describe, expect, it } from "vitest";
import { addDays, daysBetween, inDaysLabel, monthOf, shortDate } from "./dates.ts";

describe("dates", () => {
  it("adds days across month ends", () => {
    expect(addDays("2030-12-30", 3)).toBe("2031-01-02");
    expect(addDays("2030-03-01", -1)).toBe("2030-02-28");
  });
  it("counts days between", () => {
    expect(daysBetween("2030-12-10", "2030-12-13")).toBe(3);
    expect(daysBetween("2030-12-10", "2030-12-08")).toBe(-2);
  });
  it("labels days until", () => {
    expect(inDaysLabel("2030-12-10", "2030-12-10")).toBe("today");
    expect(inDaysLabel("2030-12-11", "2030-12-10")).toBe("in 1 day");
    expect(inDaysLabel("2030-12-13", "2030-12-10")).toBe("in 3 days");
    expect(inDaysLabel("2030-12-08", "2030-12-10")).toBe("2 days ago");
  });
  it("formats", () => {
    expect(monthOf("2030-12-10")).toBe("2030-12");
    expect(shortDate("2030-12-09")).toBe("Dec 9");
  });
});
