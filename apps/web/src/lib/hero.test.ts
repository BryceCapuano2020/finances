import { describe, expect, it } from "vitest";
import { calendarMonthOf, heroChip, heroGap, spendingView, tintFor } from "./hero.ts";

describe("heroGap", () => {
  it("subtracts the two shown figures, so the chip matches the numbers beside it", () => {
    expect(heroGap(1_050, 949)).toBe(200);
    expect(heroChip(heroGap(1_050, 949))?.amount).toBe("$2");
    expect(heroGap(949, 1_050)).toBe(-200);
  });
});

describe("heroChip", () => {
  it("points down in green when under usual and up in plain ink when over", () => {
    expect(heroChip(-67100)).toEqual({ arrow: "down", amount: "$671", tone: "pos" });
    expect(heroChip(16800)).toEqual({ arrow: "up", amount: "$168", tone: "neutral" });
  });
  it("hides when the gap rounds to zero whole dollars", () => {
    expect(heroChip(49)).toBeNull();
    expect(heroChip(-49)).toBeNull();
    expect(heroChip(50)?.amount).toBe("$1");
  });
  it("stays neutral within the larger of $25 and 15% of usual", () => {
    expect(heroChip(2000, 10000)?.tone).toBe("neutral");
    expect(heroChip(-2000, 10000)?.tone).toBe("neutral");
    expect(heroChip(3000, 10000)?.tone).toBe("neutral");
    expect(heroChip(-3000, 10000)?.tone).toBe("pos");
    expect(heroChip(14000, 100000)?.tone).toBe("neutral");
    expect(heroChip(16000, 100000)?.tone).toBe("neutral");
  });
  it("is hidden without a gap", () => {
    expect(heroChip(0)).toBeNull();
  });
});

describe("tintFor", () => {
  it("fades from the strongest accent for the biggest slice", () => {
    expect(tintFor(0, 6)).toBe(100);
    expect(tintFor(5, 6)).toBeLessThan(tintFor(1, 6));
    expect(tintFor(5, 6)).toBeGreaterThanOrEqual(12);
  });
});

import { monthName } from "./dates.ts";

describe("monthName", () => {
  it("spells the month out", () => {
    expect(monthName("2030-12")).toBe("December");
    expect(monthName("2031-01")).toBe("January");
  });
});

import { projectedVisible } from "./hero.ts";

describe("projectedVisible", () => {
  it("waits for seven days of data", () => {
    expect(projectedVisible("2030-12-06")).toBe(false);
    expect(projectedVisible("2030-12-07")).toBe(true);
    expect(projectedVisible("2030-11-30")).toBe(true);
  });
});

import { comparePeriod, countedSpending, periodOf } from "@finances/core";
import { demoSnapshot } from "../fixtures.ts";

describe("demo deposit refund", () => {
  it("ends the November pace at the month's net spending", () => {
    const snapshot = demoSnapshot();
    const { current } = comparePeriod(
      snapshot,
      periodOf("month", "2026-11-30"),
      "2026-11-30",
      "usual",
    );
    const rows = countedSpending(snapshot, "2026-11", true);
    expect(rows.length).toBeGreaterThan(0);
    const net = rows.reduce((sum, t) => sum - t.amountCents, 0);
    expect(current.at(-1)).toBe(net);
  });
});

describe("spendingView", () => {
  it("leaves bills out of both lines", () => {
    const snapshot = demoSnapshot();
    const month = periodOf("month", snapshot.asOf);
    const flexible = spendingView(snapshot, month, snapshot.asOf, "usual", undefined);
    const all = comparePeriod(snapshot, month, snapshot.asOf, "usual", undefined);
    expect(flexible.spentCents).toBeLessThan(all.spentCents);
    expect(flexible.referenceTotalCents).toBeLessThan(all.referenceTotalCents);
  });
});

describe("calendarMonthOf", () => {
  it("shows the current month under a year that holds today, else its edge month", () => {
    const today = "2030-12-10";
    expect(calendarMonthOf(periodOf("year", "2030-01-01"), today)).toBe("2030-12");
    expect(calendarMonthOf(periodOf("year", "2029-01-01"), today)).toBe("2029-12");
    expect(calendarMonthOf(periodOf("year", "2031-01-01"), today)).toBe("2031-01");
  });
  it("uses the first month of a month, week or day", () => {
    expect(calendarMonthOf(periodOf("month", "2030-10-01"), "2030-12-10")).toBe("2030-10");
    expect(calendarMonthOf(periodOf("week", "2030-12-08"), "2030-12-10")).toBe("2030-12");
  });
});
