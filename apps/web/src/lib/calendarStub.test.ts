import { describe, expect, it } from "vitest";
import { DEMO_TODAY, demoSnapshot } from "../fixtures.ts";
import { billsLeftCents, calendarMonth, dayTransactions } from "./calendarStub.ts";

describe("calendar stand-in", () => {
  const days = calendarMonth(demoSnapshot(), "2030-12", DEMO_TODAY);
  it("covers whole weeks and marks today", () => {
    expect(days.length % 7).toBe(0);
    expect(days.filter((d) => d.isToday)).toHaveLength(1);
    expect(days.filter((d) => d.inMonth)).toHaveLength(31);
  });
  it("shades days with flex spend and leaves the rest at 0", () => {
    expect(days.some((d) => d.shade > 0)).toBe(true);
    for (const d of days) expect(d.shade === 0).toBe(d.flexCents <= 0);
  });
  it("lists transactions for a day and bills left", () => {
    const busy = days.find((d) => d.flexCents > 0);
    expect(dayTransactions(demoSnapshot(), busy?.date ?? "").length).toBeGreaterThan(0);
    expect(billsLeftCents(demoSnapshot(), "2030-12", DEMO_TODAY)).toBeGreaterThanOrEqual(0);
  });
});
