import { formatPercent } from "@finances/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  formatCents,
  formatDollars,
  formatNet,
  formatSigned,
  rowsToShow,
  rowsToTotal,
  setShowCents,
  signed,
} from "./format.ts";

afterEach(() => setShowCents(false));

describe("signed", () => {
  it("uses the core dollar formatter and never a minus", () => {
    expect(signed(1250)).toBe("+$13");
    expect(signed(-1250)).toBe("$13");
    expect(signed(0)).toBe("$0");
  });
  it("takes any formatter", () => {
    expect(signed(0.0123, formatPercent)).toBe("+1.2%");
    expect(signed(-0.02, formatPercent)).toBe("-2.0%");
  });
});

describe("show cents", () => {
  it("shows whole dollars by default", () => {
    expect(formatCents(12_345)).toBe("$123");
    expect(formatDollars(12_350)).toBe("$124");
    expect(formatSigned(-12_345)).toBe("$123");
    expect(formatNet(-12_345)).toBe("+$123");
    expect(signed(12_345)).toBe("+$123");
  });

  it("shows cents everywhere once turned on", () => {
    setShowCents(true);
    expect(formatCents(12_345)).toBe("$123.45");
    expect(formatDollars(12_350)).toBe("$123.50");
    expect(formatSigned(12_345)).toBe("+$123.45");
    expect(formatNet(-12_345)).toBe("+$123.45");
    expect(signed(-12_345)).toBe("$123.45");
  });

  it("rounds rows to whole dollars that add up, and keeps exact cents when shown", () => {
    const rows = [3_340, 3_330, 3_330];
    expect(rowsToShow(rows)).toEqual([3_400, 3_300, 3_300]);
    expect(rowsToShow([-89_750])).toEqual([-89_800]);
    setShowCents(true);
    expect(rowsToShow(rows)).toEqual(rows);
  });
});

describe("rowsToTotal", () => {
  it("rounds rows so they add up to a whole-dollar total", () => {
    expect(rowsToTotal([3_340, 3_340, 3_340], 10_000)).toEqual([3_400, 3_300, 3_300]);
    expect(rowsToTotal([3_360, 3_360, 3_360], 10_000)).toEqual([3_400, 3_300, 3_300]);
    expect(rowsToTotal([-2_550, 12_550], 10_000)).toEqual([-2_500, 12_500]);
  });

  it("rounds on their own when the total is not their sum", () => {
    expect(rowsToTotal([1_040, 2_060], 9_900)).toEqual([1_000, 2_100]);
  });

  it("keeps exact cents when shown", () => {
    setShowCents(true);
    expect(rowsToTotal([3_340, 3_340], 6_700)).toEqual([3_340, 3_340]);
  });
});
