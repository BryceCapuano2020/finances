import type { Category, RecurringStream } from "@finances/core";
import { describe, expect, it } from "vitest";
import { dueTotal, monthGrid, occurrences, upcoming } from "./recurring.ts";

const s = (
  id: string,
  cadence: RecurringStream["cadence"],
  nextDate: string | null,
  amountCents = 1000,
): RecurringStream => ({
  id,
  merchant: id,
  cadence,
  amountCents,
  accountId: null,
  categoryId: null,
  lastDate: null,
  nextDate,
});

describe("occurrences", () => {
  it("steps weekly", () => {
    expect(occurrences(s("w", "weekly", "2030-12-03"), "2030-12-01", "2030-12-31")).toEqual([
      "2030-12-03",
      "2030-12-10",
      "2030-12-17",
      "2030-12-24",
      "2030-12-31",
    ]);
  });
  it("steps monthly and clamps month ends", () => {
    expect(occurrences(s("m", "monthly", "2030-11-30"), "2030-12-01", "2031-02-28")).toEqual([
      "2030-12-30",
      "2031-01-30",
      "2031-02-28",
    ]);
  });
  it("returns nothing without a next date", () => {
    expect(occurrences(s("x", "monthly", null), "2030-12-01", "2030-12-31")).toEqual([]);
  });
});

describe("semimonthly", () => {
  it("lands on two fixed days a month without drifting", () => {
    expect(occurrences(s("p", "semimonthly", "2030-12-01"), "2030-12-01", "2031-02-20")).toEqual([
      "2030-12-01",
      "2030-12-16",
      "2031-01-01",
      "2031-01-16",
      "2031-02-01",
      "2031-02-16",
    ]);
  });
  it("pairs a late anchor with the day 15 earlier", () => {
    expect(occurrences(s("p", "semimonthly", "2030-12-30"), "2030-12-01", "2031-02-28")).toEqual([
      "2030-12-30",
      "2031-01-15",
      "2031-01-30",
      "2031-02-15",
      "2031-02-28",
    ]);
  });
});

describe("upcoming in a window", () => {
  const income: Category = {
    id: "pay",
    name: "Paychecks",
    group: "Income",
    kind: "income",
    variability: null,
    rollover: false,
    emoji: "",
    disabled: false,
  };
  it("lists every occurrence of a weekly stream", () => {
    const list = upcoming([s("w", "weekly", "2030-12-11")], "2030-12-10", 22, []);
    expect(list.map((u) => u.date)).toEqual([
      "2030-12-11",
      "2030-12-18",
      "2030-12-25",
      "2031-01-01",
    ]);
  });
  it("does not count income streams as bills due", () => {
    const pay = { ...s("pay", "biweekly", "2030-12-12", 320000), categoryId: "pay" };
    const list = upcoming([pay, s("rent", "monthly", "2030-12-13", 200000)], "2030-12-10", 14, [
      income,
    ]);
    expect(list.find((u) => u.stream.id === "pay")?.income).toBe(true);
    expect(dueTotal(list)).toBe(200000);
  });
});

describe("upcoming", () => {
  it("sorts and limits to a window", () => {
    const list = upcoming(
      [
        s("b", "monthly", "2030-12-20"),
        s("a", "monthly", "2030-12-12"),
        s("c", "monthly", "2031-03-01"),
      ],
      "2030-12-10",
      30,
      [],
    );
    expect(list.map((u) => u.stream.id)).toEqual(["a", "b"]);
    expect(list[0]?.days).toBe(2);
    expect(dueTotal(list)).toBe(2000);
  });
});

describe("monthGrid", () => {
  it("builds Sunday-first weeks with items", () => {
    const grid = monthGrid("2030-12", [s("a", "monthly", "2030-12-12")]);
    expect(grid.length).toBe(5);
    expect(grid[0]?.length).toBe(7);
    const cell = grid.flat().find((c) => c.date === "2030-12-12");
    expect(cell?.items.length).toBe(1);
    expect(cell?.inMonth).toBe(true);
    expect(grid[0]?.[0]?.date).toBe("2030-12-01");
  });
});
