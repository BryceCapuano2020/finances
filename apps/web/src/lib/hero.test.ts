import { describe, expect, it } from "vitest";
import { heroChip, tintFor } from "./hero.ts";

describe("heroChip", () => {
  it("points down in green when under usual and up in red when over", () => {
    expect(heroChip(-67100)).toEqual({ arrow: "down", amount: "$671", tone: "pos" });
    expect(heroChip(16800)).toEqual({ arrow: "up", amount: "$168", tone: "neg" });
  });
  it("hides when the gap rounds to zero whole dollars", () => {
    expect(heroChip(49)).toBeNull();
    expect(heroChip(-49)).toBeNull();
    expect(heroChip(50)?.amount).toBe("$1");
  });
  it("stays neutral within the larger of $25 and 15% of usual", () => {
    expect(heroChip(2000, 10000)?.tone).toBe("neutral");
    expect(heroChip(-2000, 10000)?.tone).toBe("neutral");
    expect(heroChip(3000, 10000)?.tone).toBe("neg");
    expect(heroChip(-3000, 10000)?.tone).toBe("pos");
    expect(heroChip(14000, 100000)?.tone).toBe("neutral");
    expect(heroChip(16000, 100000)?.tone).toBe("neg");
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
  it("never makes the November pace dip", () => {
    const { current } = comparePeriod(
      demoSnapshot(),
      periodOf("month", "2030-11-30"),
      "2030-11-30",
      "usual",
    );
    expect(current.length).toBeGreaterThan(20);
    for (let i = 1; i < current.length; i += 1) {
      expect(current[i] ?? 0).toBeGreaterThanOrEqual(current[i - 1] ?? 0);
    }
  });
});
