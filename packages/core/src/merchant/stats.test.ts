import { describe, expect, it } from "vitest";
import { vsAverageCents } from "../budget/figures.ts";
import { demoSnapshot } from "../demo/snapshot.ts";
import type { Transaction } from "../domain.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import {
  merchantAverageCents,
  merchantMonthly,
  merchantSpentCents,
  merchantTopCategoryId,
  merchantVersusUsual,
  merchantWeekday,
  merchantWeekdayAverageCents,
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

const of = (transactions: Transaction[]) => ({ ...demoSnapshot(), transactions });

const list = [
  tx("1", "2026-12-03", -1_000),
  tx("2", "2026-12-10", -2_000),
  tx("3", "2026-11-05", -500),
  tx("4", "2026-11-06", 300),
  tx("5", "2025-12-20", -9_000),
  tx("6", "2026-12-04", -7_000, { merchant: "Other" }),
  tx("7", "2026-11-07", -400, { categoryId: "snacks" }),
];

describe("merchantMonthly", () => {
  it("returns twelve months ending at the as of month, spend net of refunds", () => {
    const months = merchantMonthly(of(list), "Corner Market", "2026-12-14");
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ month: "2026-01", cents: 0 });
    expect(months.at(-1)).toEqual({ month: "2026-12", cents: 3_000 });
    expect(months.at(-2)).toEqual({ month: "2026-11", cents: 600 });
  });
});

describe("merchantSpentCents", () => {
  it("sums outflows in the as of month", () => {
    expect(merchantSpentCents(of(list), "Corner Market", "2026-12-14")).toBe(3_000);
    expect(merchantSpentCents(of(list), "Nobody", "2026-12-14")).toBe(0);
  });
});

describe("merchantWeekday", () => {
  it("totals twelve months of spend by weekday, Monday first", () => {
    const days = merchantWeekday(of(list), "Corner Market", "2026-12-14");
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.cents)).toEqual([0, 0, 0, 3_500, -300, 400, 0]);
  });
});

describe("merchantTopCategoryId", () => {
  it("returns the most common category, or null", () => {
    expect(merchantTopCategoryId(list, "Corner Market")).toBe("groceries");
    expect(merchantTopCategoryId(list, "Nobody")).toBeNull();
  });
});

describe("merchantVersusUsual", () => {
  const snapshot = demoSnapshot();
  const name = "Corner Market";
  const mid = "2026-12-10";

  it("compares month to date with usual to the same day, as the Spending hero does", () => {
    const { gapCents, usualToDateCents, complete } = merchantVersusUsual(snapshot, name, mid);
    const cmp = comparePeriod(
      { ...snapshot, transactions: snapshot.transactions.filter((t) => t.merchant === name) },
      periodOf("month", "2026-12-01"),
      mid,
      "usual",
    );
    expect(complete).toBe(true);
    expect(usualToDateCents).toBe(cmp.referenceToDateCents);
    expect(gapCents).toBe(vsAverageCents(cmp.spentCents, cmp.referenceToDateCents));
  });

  it("uses a smaller usual figure mid month than at month end", () => {
    const early = merchantVersusUsual(snapshot, name, mid).usualToDateCents;
    const late = merchantVersusUsual(snapshot, name, "2026-12-31").usualToDateCents;
    expect(early).toBeLessThan(late);
    expect(merchantVersusUsual(snapshot, name, mid).usualMonthCents).toBe(late);
  });
});

describe("merchantVersusUsual for a once a month bill", () => {
  const billDays = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map((m, i) =>
    tx(`p${i}`, `${m}-15`, -8_000, { merchant: "Power Co" }),
  );
  const run = (today: string, extra: Transaction[] = []) =>
    merchantVersusUsual(
      { ...demoSnapshot(), transactions: [...billDays, ...extra] },
      "Power Co",
      today,
    );

  it("shows no chip before the usual charge day", () => {
    expect(run("2026-12-10").complete).toBe(false);
  });

  it("compares an early bill against the usual month", () => {
    expect(
      run("2026-12-10", [tx("e", "2026-12-05", -6_000, { merchant: "Power Co" })]),
    ).toMatchObject({ complete: true, usualToDateCents: 8_000, gapCents: -2_000 });
  });

  it("compares against the usual month once this month's bill posts", () => {
    const paid = run("2026-12-20", [tx("n", "2026-12-15", -9_000, { merchant: "Power Co" })]);
    expect(paid).toMatchObject({ complete: true, usualToDateCents: 8_000, gapCents: 1_000 });
  });

  it("shows no chip while this month's bill has not posted, even past its usual day", () => {
    expect(run("2026-12-20").complete).toBe(false);
  });
});

describe("merchantAverageCents", () => {
  it("averages complete months from the first charge", () => {
    const gym = [
      tx("g1", "2026-07-02", -3_000, { merchant: "Gym" }),
      tx("g2", "2026-08-02", -3_000, { merchant: "Gym" }),
      tx("g3", "2026-09-02", -3_000, { merchant: "Gym" }),
      tx("g4", "2026-12-02", -9_000, { merchant: "Gym" }),
    ];
    expect(merchantAverageCents(of(gym), "Gym", "2026-12-14")).toBe(Math.round(9_000 / 5));
  });

  it("is zero without charges", () => {
    expect(merchantAverageCents(of([]), "Gym", "2026-12-14")).toBe(0);
  });
});

describe("merchantWeekdayAverageCents", () => {
  it("averages the seven weekday bars", () => {
    const week = [tx("w", "2026-12-02", -7_000)];
    expect(merchantWeekdayAverageCents(of(week), "Corner Market", "2026-12-15")).toBe(1_000);
  });
  it("is zero with no spending", () => {
    expect(merchantWeekdayAverageCents(of([]), "Corner Market", "2026-12-15")).toBe(0);
  });
  it("matches the mean of merchantWeekday for the demo", () => {
    const snapshot = demoSnapshot();
    const days = merchantWeekday(snapshot, "Corner Market", "2026-12-15");
    expect(merchantWeekdayAverageCents(snapshot, "Corner Market", "2026-12-15")).toBe(
      Math.round(days.reduce((s, d) => s + d.cents, 0) / 7),
    );
  });
});

describe("merchantVersusUsual after a rename", () => {
  const rows = ["2026-09", "2026-10", "2026-11", "2026-12"].flatMap((month) =>
    ["05", "12"].map((day) =>
      tx(`${month}-${day}`, `${month}-${day}`, -5000, {
        merchant: "Corner Cafe",
        sourceMerchant: "SQ CRNR",
      }),
    ),
  );

  it("compares the renamed charges, asked for by the original name", () => {
    const snapshot = { ...demoSnapshot(), transactions: rows };
    expect(merchantVersusUsual(snapshot, "SQ CRNR", "2026-12-21")).toMatchObject({
      gapCents: 0,
      usualMonthCents: 10000,
    });
  });
});
