import { describe, expect, it } from "vitest";
import {
  cadenceChoices,
  cadenceFrom,
  cadenceName,
  choiceOf,
  secondDayOf,
  signedFor,
} from "./choice.ts";

describe("cadence choices", () => {
  it("names every cadence in plain words", () => {
    expect(cadenceName({ every: "week", interval: 2 })).toBe("Every 2 weeks");
    expect(cadenceName({ every: "month", interval: 1, day: 8 })).toBe("Monthly");
    expect(cadenceName({ every: "month", interval: 1, day: "last" })).toBe("Last day of the month");
    expect(cadenceName({ every: "month", interval: 3, day: 1 })).toBe("Quarterly");
    expect(cadenceName({ every: "month", interval: 12, day: 1 })).toBe("Yearly");
    expect(cadenceName({ every: "half-month", days: [1, 15] })).toBe("Twice a month");
  });

  it("names no rhythm when none is known", () => {
    expect(cadenceName({ every: "unknown" })).toBeNull();
    expect(choiceOf({ every: "unknown" })).toBeNull();
    expect(secondDayOf({ every: "unknown" }, "2030-12-05")).toBe("last");
    expect(cadenceFrom("Monthly", "2030-12-05", "last", { every: "unknown" })).toEqual({
      every: "month",
      interval: 1,
      day: 5,
    });
  });

  it("round trips each choice", () => {
    for (const choice of cadenceChoices) {
      expect(choiceOf(cadenceFrom(choice, "2030-12-05", 20))).toBe(choice);
    }
  });

  it("takes the day from the next date", () => {
    expect(cadenceFrom("Quarterly", "2030-12-05", 20)).toEqual({
      every: "month",
      interval: 3,
      day: 5,
    });
    expect(cadenceFrom("Twice a month", "2030-12-05", "last")).toEqual({
      every: "half-month",
      days: [5, "last"],
    });
  });

  it("keeps the second day apart from the first", () => {
    expect(cadenceFrom("Twice a month", "2030-12-15", 15)).toEqual({
      every: "half-month",
      days: [15, 1],
    });
  });

  it("keeps a last day of the month when the date still is one", () => {
    const last = { every: "month", interval: 1, day: "last" } as const;
    expect(cadenceFrom("Monthly", "2030-11-30", 1, last)).toEqual(last);
    expect(cadenceFrom("Monthly", "2030-11-29", 1, last)).toEqual({ ...last, day: 29 });
  });
});

describe("short months", () => {
  it("keeps the 31st when the shown date is only the month's last day", () => {
    const day31 = { every: "month", interval: 1, day: 31 } as const;
    expect(cadenceFrom("Every 2 months", "2030-11-30", 1, day31)).toEqual({
      every: "month",
      interval: 2,
      day: 31,
    });
  });

  it("keeps last in a half month pair, on either side", () => {
    const pair = { every: "half-month", days: [15, "last"] } as const;
    const copy = { ...pair, days: [...pair.days] as [number, "last"] };
    expect(secondDayOf(copy, "2030-11-30")).toBe(15);
    expect(cadenceFrom("Twice a month", "2030-11-30", 15, copy)).toEqual({
      every: "half-month",
      days: ["last", 15],
    });
    expect(secondDayOf(copy, "2030-11-15")).toBe("last");
  });
});

describe("signedFor", () => {
  it("is money in for a paycheck and money out otherwise", () => {
    expect([signedFor("paycheck", 5), signedFor("bill", 5), signedFor("subscription", 5)]).toEqual([
      5, -5, -5,
    ]);
  });
});
