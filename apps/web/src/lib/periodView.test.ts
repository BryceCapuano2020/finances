import { periodOf } from "@finances/core";
import { describe, expect, it } from "vitest";
import { budgetMonth, periodLabel, periodThrough, withKind } from "./periodView.ts";

describe("periodLabel", () => {
  it("names each kind", () => {
    expect(periodLabel(periodOf("day", "2030-12-10"))).toBe("Tue, Dec 10");
    expect(periodLabel(periodOf("week", "2030-12-10"))).toBe("Dec 9 to Dec 15");
    expect(periodLabel(periodOf("month", "2030-12-10"))).toBe("December");
    expect(periodLabel(periodOf("year", "2030-12-10"))).toBe("2030");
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
  it("uses the month containing the period start", () => {
    expect(budgetMonth(periodOf("week", "2030-12-31"))).toBe("2030-12");
    expect(budgetMonth(periodOf("year", "2030-12-31"))).toBe("2030-01");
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
