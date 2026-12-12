import { describe, expect, it } from "vitest";
import { heroChip, heroDay, tintFor } from "./hero.ts";

describe("heroDay", () => {
  it("is today for the current month, the month end for past ones and day 1 for future ones", () => {
    expect(heroDay("2030-12-10", "2030-12")).toBe("2030-12-10");
    expect(heroDay("2030-12-10", "2030-11")).toBe("2030-11-30");
    expect(heroDay("2030-12-10", "2031-01")).toBe("2031-01-01");
  });
});

describe("heroChip", () => {
  it("points down in green when under usual and up in red when over", () => {
    expect(heroChip(-67100)).toEqual({ arrow: "down", amount: "$671", tone: "pos" });
    expect(heroChip(16800)).toEqual({ arrow: "up", amount: "$168", tone: "neg" });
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

import { spendingPace } from "@finances/core";
import { demoSnapshot } from "../fixtures.ts";

describe("demo deposit refund", () => {
  it("never makes the November pace dip", () => {
    const { current } = spendingPace(demoSnapshot(), "2030-11-30");
    expect(current.length).toBeGreaterThan(20);
    for (let i = 1; i < current.length; i += 1) {
      expect(current[i] ?? 0).toBeGreaterThanOrEqual(current[i - 1] ?? 0);
    }
  });
});
