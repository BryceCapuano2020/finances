import { describe, expect, it } from "vitest";
import {
  formatAxis,
  formatCents,
  formatDayNet,
  formatDollars,
  formatNet,
  formatPercent,
  formatSigned,
  niceTicks,
  searchAmountCents,
} from "./money.ts";

describe("formatCents", () => {
  it("formats positive amounts with grouping", () => {
    expect(formatCents(123456)).toBe("$1,234.56");
  });

  it("puts the sign before the currency symbol", () => {
    expect(formatCents(-5)).toBe("-$0.05");
  });

  it("formats zero", () => {
    expect(formatCents(0)).toBe("$0.00");
  });

  it("rejects fractional cents", () => {
    expect(() => formatCents(1.5)).toThrow(RangeError);
  });
});

describe("formatDollars", () => {
  it("rounds to whole dollars and keeps the sign", () => {
    expect(formatDollars(123456)).toBe("$1,235");
    expect(formatDollars(-150000)).toBe("-$1,500");
    expect(formatDollars(-40)).toBe("$0");
  });
});

describe("formatPercent", () => {
  it("formats a ratio", () => {
    expect(formatPercent(0.341)).toBe("34.1%");
    expect(formatPercent(-0.012, 2)).toBe("-1.20%");
  });
});

describe("edge cases", () => {
  it("never prints negative zero", () => {
    expect(formatCents(-0)).toBe("$0.00");
    expect(formatDollars(-0)).toBe("$0");
  });

  it("rejects values that are not finite", () => {
    expect(() => formatDollars(Number.NaN)).toThrow(RangeError);
  });
});

describe("niceTicks", () => {
  it("starts at 0 and uses round steps", () => {
    expect(niceTicks(1000, 4)).toEqual([0, 250, 500, 750, 1000]);
    expect(niceTicks(940, 4)).toEqual([0, 250, 500, 750, 1000]);
    expect(niceTicks(87, 4)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(1800, 4)).toEqual([0, 500, 1000, 1500, 2000]);
    expect(niceTicks(7, 5)).toEqual([0, 2, 4, 6, 8]);
  });

  it("returns only zero and one step for an empty range", () => {
    expect(niceTicks(0, 4)).toEqual([0, 1]);
  });
});

describe("formatAxis", () => {
  it("shortens thousands and millions", () => {
    expect(formatAxis(0)).toBe("$0");
    expect(formatAxis(50000)).toBe("$500");
    expect(formatAxis(100000)).toBe("$1K");
    expect(formatAxis(250000)).toBe("$2.5K");
    expect(formatAxis(15000000)).toBe("$150K");
    expect(formatAxis(120000000)).toBe("$1.2M");
  });
});

describe("formatSigned", () => {
  it("uses a plus and the true minus sign", () => {
    expect(formatSigned(45700)).toBe("+$457");
    expect(formatSigned(-45700)).toBe("−$457");
    expect(formatSigned(0)).toBe("$0");
  });
});

describe("searchAmountCents", () => {
  it("reads dollars with optional sign, symbol and commas", () => {
    expect(searchAmountCents("12.50")).toBe(1250);
    expect(searchAmountCents("$12.5")).toBe(1250);
    expect(searchAmountCents("-$1,200")).toBe(120000);
  });
  it("rejects words and long fractions", () => {
    expect(searchAmountCents("coffee")).toBeNull();
    expect(searchAmountCents("12.505")).toBeNull();
    expect(searchAmountCents("")).toBeNull();
  });
});

describe("formatNet", () => {
  it("uses the real minus for a negative net amount", () => {
    expect(formatNet(-72500)).toBe("\u2212$725");
    expect(formatNet(72500)).toBe("$725");
    expect(formatNet(-20)).toBe("$0");
  });
});

describe("formatDayNet", () => {
  it("shows net money in with a plus and spending plain", () => {
    expect(formatDayNet(-89800)).toBe("+$898");
    expect(formatDayNet(21100)).toBe("$211");
    expect(formatDayNet(0)).toBe("$0");
  });
});
