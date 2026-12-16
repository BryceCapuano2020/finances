import { describe, expect, it } from "vitest";
import {
  calendarMonthOf,
  gapChart,
  gapSeries,
  heroChip,
  heroGap,
  landedAt,
  spendingView,
  tintFor,
} from "./hero.ts";

describe("heroGap", () => {
  it("subtracts exact cents and rounds once, so the chip and Difference agree", () => {
    expect(heroGap(1_050, 949)).toBe(100);
    expect(heroChip(heroGap(1_050, 949))?.amount).toBe("$1");
    expect(heroGap(949, 1_050)).toBe(-100);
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
      periodOf("month", "2030-11-30"),
      "2030-11-30",
      "usual",
    );
    const net = countedSpending(snapshot, "2030-11", true).reduce(
      (sum, t) => sum - t.amountCents,
      0,
    );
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

describe("landedAt", () => {
  it("moves the end of a projection to the headline and keeps the start", () => {
    expect(landedAt([100, 150, 200], 300)).toEqual([100, 200, 300]);
    expect(landedAt([100, 150, 200], 200)).toEqual([100, 150, 200]);
  });
});

describe("gapSeries", () => {
  it("is this period minus the comparison, with a flat projection", () => {
    const { line, projection } = gapSeries([0, 100, 250], [0, 150, 200, 400, 500], true);
    expect(line).toEqual([0, -50, 50]);
    expect(projection).toEqual([50, 50, 50]);
  });

  it("has no projection when it is not shown", () => {
    expect(gapSeries([0, 100], [0, 80, 90], false).projection).toBeNull();
  });
});

describe("gapChart", () => {
  it("centres zero and mirrors the ticks", () => {
    const chart = gapChart([0, 5000, -3000], [-3000, -3000], 5);
    expect(chart.line.map((p) => p.y)).toEqual([0.5, expect.any(Number), expect.any(Number)]);
    expect(chart.line[1]?.y).toBeLessThan(0.5);
    expect(chart.line[2]?.y).toBeGreaterThan(0.5);
    expect(chart.end).toEqual(chart.line[2]);
    expect(chart.projection?.[0]?.x).toBe(0.5);
    const cents = chart.ticks.map((t) => t.cents);
    expect(cents).toContain(0);
    expect(
      cents
        .filter((c) => c > 0)
        .map((c) => -c)
        .sort((a, b) => a - b),
    ).toEqual(cents.filter((c) => c < 0).sort((a, b) => a - b));
  });
});

describe("gapChart range", () => {
  it("covers the projection and rounds up to a symmetric nice range", () => {
    const chart = gapChart([0, 24600], [24600, 24600], 5);
    expect(chart.ticks.map((t) => t.cents)).toEqual([-40000, -20000, 0, 20000, 40000]);
    expect(chart.projection?.every((p) => p.y > 0 && p.y < 0.5)).toBe(true);
  });
});

describe("gapChart floor", () => {
  it("keeps whole dollar ticks when there is no gap", () => {
    const chart = gapChart([0], null, 2);
    expect(chart.ticks.every((t) => t.cents % 100 === 0)).toBe(true);
    expect(new Set(chart.ticks.map((t) => t.cents)).size).toBe(5);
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
