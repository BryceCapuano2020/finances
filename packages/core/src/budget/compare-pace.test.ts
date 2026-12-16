import { describe, expect, it } from "vitest";
import { finish, projectedCurve } from "./compare-pace.ts";
import { isMeaningfulGap } from "./gap-band.ts";

describe("isMeaningfulGap", () => {
  it("ignores gaps inside the larger of $25 and 15 percent of usual", () => {
    expect(isMeaningfulGap(2000, 10000)).toBe(false);
    expect(isMeaningfulGap(-2000, 10000)).toBe(false);
    expect(isMeaningfulGap(3000, 10000)).toBe(true);
    expect(isMeaningfulGap(-3000, 10000)).toBe(true);
  });
  it("uses 15 percent when usual is large", () => {
    expect(isMeaningfulGap(14000, 100000)).toBe(false);
    expect(isMeaningfulGap(16000, 100000)).toBe(true);
  });
});

describe("projectedCurve", () => {
  const current = [0, 100, 200, 300];
  const reference = [0, 50, 100, 150, 150, 650, 700];
  it("starts at today and follows the reference steps", () => {
    expect(projectedCurve(current, reference)).toEqual([300, 300, 800, 850]);
  });
  it("is null without a reference or days left", () => {
    expect(projectedCurve(current, [])).toBeNull();
    expect(projectedCurve([0, 1, 2], [0, 1, 2])).toBeNull();
  });
});

describe("referenceToDateIsTotal", () => {
  const label = { kind: "month", period: null } as const;
  it("is true when the reference adds nothing after today", () => {
    expect(finish([0, 500], [0, 800, 800], "dayOfMonth", label, true).referenceToDateIsTotal).toBe(
      true,
    );
  });
  it("is false when the reference still grows after today", () => {
    expect(finish([0, 500], [0, 800, 900], "dayOfMonth", label, true).referenceToDateIsTotal).toBe(
      false,
    );
  });
});
