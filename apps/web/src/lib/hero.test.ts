import { countedSpending } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  calendarMonthOf,
  gapChart,
  gapSeries,
  heroChip,
  landedAt,
  spendingView,
  tintFor,
} from "./hero.ts";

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

import { comparePeriod, periodOf } from "@finances/core";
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
  const snapshot = demoSnapshot();
  const today = snapshot.asOf;
  const month = periodOf("month", today);
  const view = (chart: "flexible" | "difference" | "band") =>
    spendingView(snapshot, month, today, "usual", undefined, chart);

  it("leaves bills out of both lines when flexible only", () => {
    const flexible = view("flexible");
    const band = view("band");
    expect(flexible.bills).toBeNull();
    expect(flexible.cmp.spentCents).toBeLessThan(band.cmp.spentCents);
    expect(flexible.cmp.referenceTotalCents).toBeLessThan(band.cmp.referenceTotalCents);
  });

  it("splits the total into flexible spending and a bill band", () => {
    const flexible = view("flexible");
    const band = view("band");
    const bills = band.bills ?? [];
    expect(bills.length).toBeGreaterThanOrEqual(band.cmp.current.length);
    const today = band.cmp.current.length - 1;
    expect(bills[today]).toBeGreaterThan(0);
    const nonMonthly = new Set(
      snapshot.categories.filter((c) => c.variability === "non_monthly").map((c) => c.id),
    );
    const nonMonthlyCents = countedSpending(snapshot, "2030-12", true)
      .filter(
        (t) => nonMonthly.has(t.categoryId ?? "") || (t.categoryId === null && t.amountCents > 0),
      )
      .reduce((total, t) => total - t.amountCents, 0);
    expect((bills[today] ?? 0) + flexible.cmp.spentCents + nonMonthlyCents).toBe(
      band.cmp.spentCents,
    );
    expect(band.flexibleCents).toBe(flexible.cmp.spentCents);
    expect(bills.every((c, i) => c >= (bills[i - 1] ?? 0))).toBe(true);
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

describe("spendingView band", () => {
  it("steps the bills band through the rest of the month", () => {
    const snapshot = demoSnapshot();
    const band = spendingView(
      snapshot,
      periodOf("month", snapshot.asOf),
      snapshot.asOf,
      "usual",
      undefined,
      "band",
    );
    expect(band.bills).toHaveLength(band.cmp.reference.length);
    expect(band.bills?.at(-1)).toBeGreaterThan(band.bills?.[band.cmp.current.length - 1] ?? 0);
  });
});

describe("spendingView band never decreases", () => {
  it("holds the band level when a bill category is refunded", () => {
    const snapshot = demoSnapshot();
    const rent = snapshot.transactions.find((t) => t.categoryId === "rent" && t.amountCents < 0);
    const refund = {
      ...(rent as NonNullable<typeof rent>),
      id: "refund",
      amountCents: 150000,
      date: snapshot.asOf,
    };
    const band = spendingView(
      { ...snapshot, transactions: [...snapshot.transactions, refund] },
      periodOf("month", snapshot.asOf),
      snapshot.asOf,
      "usual",
      undefined,
      "band",
    );
    const bills = band.bills ?? [];
    expect(bills.every((c, i) => c >= (bills[i - 1] ?? 0))).toBe(true);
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
