import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import {
  merchantMonthly,
  merchantSpentCents,
  merchantTopCategoryId,
  merchantVersusAverage,
  merchantWeekday,
} from "./stats.ts";

const tx = (
  id: string,
  date: string,
  amountCents: number,
  over: Partial<Transaction> = {},
): Transaction => ({
  id,
  accountId: "a",
  date,
  amountCents,
  merchant: "Corner Market",
  rawDescription: "",
  categoryId: "groceries",
  notes: "",
  pending: false,
  reviewed: true,
  ...over,
});

const list = [
  tx("1", "2030-12-03", -1_000),
  tx("2", "2030-12-10", -2_000),
  tx("3", "2030-11-05", -500),
  tx("4", "2030-11-06", 300),
  tx("5", "2029-12-20", -9_000),
  tx("6", "2030-12-04", -7_000, { merchant: "Other" }),
  tx("7", "2030-11-07", -400, { categoryId: "snacks" }),
];

describe("merchantMonthly", () => {
  it("returns twelve months ending at the as of month, spend as positive cents", () => {
    const months = merchantMonthly(list, "Corner Market", "2030-12-14");
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ month: "2030-01", cents: 0 });
    expect(months.at(-1)).toEqual({ month: "2030-12", cents: 3_000 });
    expect(months.at(-2)).toEqual({ month: "2030-11", cents: 900 });
  });
});

describe("merchantSpentCents", () => {
  it("sums outflows in the as of month", () => {
    expect(merchantSpentCents(list, "Corner Market", "2030-12-14")).toBe(3_000);
    expect(merchantSpentCents(list, "Nobody", "2030-12-14")).toBe(0);
  });
});

describe("merchantWeekday", () => {
  it("totals twelve months of spend by weekday, Monday first", () => {
    const days = merchantWeekday(list, "Corner Market", "2030-12-14");
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.cents)).toEqual([0, 3_500, 0, 400, 0, 0, 0]);
  });
});

describe("merchantTopCategoryId", () => {
  it("returns the most common category, or null", () => {
    expect(merchantTopCategoryId(list, "Corner Market")).toBe("groceries");
    expect(merchantTopCategoryId(list, "Nobody")).toBeNull();
  });
});

describe("merchantVersusAverage", () => {
  it("compares the as of month with the mean of the eleven months before it", () => {
    const { averageCents, deltaCents } = merchantVersusAverage(list, "Corner Market", "2030-12-14");
    expect(averageCents).toBe(Math.round(900 / 11));
    expect(deltaCents).toBe(3_000 - averageCents);
  });
});
