import { describe, expect, it } from "vitest";
import { tx } from "../insights/testkit.ts";
import { billsLeftCents, calendarMonth, dayTransactions } from "./calendar.ts";
import { ledger, spend } from "./fixtures.ts";

const rentSeries = ["2026-09-15", "2026-10-15", "2026-11-15"].map((d, i) =>
  spend(`r${i}`, d, 150000, "rent"),
);

const day = (days: ReturnType<typeof calendarMonth>, date: string) =>
  days.find((d) => d.date === date);

describe("calendarMonth", () => {
  const snapshot = ledger({ transactions: [] });

  it("returns full Sunday to Saturday weeks", () => {
    const days = calendarMonth(snapshot, "2026-12", "2026-12-10");
    expect(days).toHaveLength(35);
    expect(days[0]?.date).toBe("2026-11-29");
    expect(days[34]?.date).toBe("2027-01-02");
  });

  it("flags in-month, today and future days", () => {
    const days = calendarMonth(snapshot, "2026-12", "2026-12-10");
    expect(day(days, "2026-11-30")).toMatchObject({ inMonth: false, isFuture: false });
    expect(day(days, "2026-12-10")).toMatchObject({
      inMonth: true,
      isToday: true,
      isFuture: false,
    });
    expect(day(days, "2026-12-11")).toMatchObject({
      inMonth: true,
      isToday: false,
      isFuture: true,
    });
  });

  it("sums flex spending per day and shades by quartile of nonzero days", () => {
    const transactions = [1, 2, 3, 4].map((n) => spend(`s${n}`, `2026-12-0${n}`, n * 1000));
    const days = calendarMonth(ledger({ transactions }), "2026-12", "2026-12-10");
    expect(day(days, "2026-12-02")?.flexCents).toBe(2000);
    expect([1, 2, 3, 4].map((n) => day(days, `2026-12-0${n}`)?.shade)).toEqual([1, 2, 3, 4]);
    expect(day(days, "2026-12-05")).toMatchObject({ flexCents: 0, shade: 0 });
  });

  it("matches counted spending, with a payback landing on the expense day", () => {
    const transactions = [
      spend("dinner", "2026-12-05", 30000),
      tx({ id: "p", date: "2026-12-09", amountCents: 10000, categoryId: "dining" }),
    ];
    const days = calendarMonth(ledger({ transactions }), "2026-12", "2026-12-10");
    expect(day(days, "2026-12-05")?.flexCents).toBe(20000);
    expect(day(days, "2026-12-09")?.flexCents).toBe(0);
  });

  it("shows paid fixed bills without shading them", () => {
    const transactions = [spend("i", "2026-12-03", 9000, "insurance")];
    const days = calendarMonth(ledger({ transactions }), "2026-12", "2026-12-10");
    expect(day(days, "2026-12-03")).toMatchObject({
      flexCents: 0,
      shade: 0,
      bills: [{ categoryId: "insurance", name: "insurance", amountCents: 9000, paid: true }],
    });
  });

  it("shows upcoming recurring streams on future days as unpaid", () => {
    const days = calendarMonth(ledger({ transactions: rentSeries }), "2026-12", "2026-12-10");
    expect(day(days, "2026-12-15")?.bills).toEqual([
      { categoryId: "rent", name: "Shop", amountCents: 150000, paid: false },
    ]);
    expect(day(days, "2026-12-14")?.bills).toEqual([]);
  });

  it("leaves days outside the month empty", () => {
    const transactions = [spend("s", "2026-11-30", 5000), ...rentSeries];
    const days = calendarMonth(ledger({ transactions }), "2026-12", "2026-12-10");
    expect(day(days, "2026-11-30")).toMatchObject({ flexCents: 0, shade: 0, bills: [] });
  });
});

describe("billsLeftCents", () => {
  const snapshot = ledger({ transactions: rentSeries });

  it("sums upcoming streams due after today in the month", () => {
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-10")).toBe(150000);
  });

  it("is zero once they are past or paid", () => {
    expect(billsLeftCents(snapshot, "2026-12", "2026-12-15")).toBe(0);
    expect(billsLeftCents(ledger({ transactions: [] }), "2026-12", "2026-12-10")).toBe(0);
  });
});

describe("dayTransactions", () => {
  it("returns counted rows for the day after payback linking", () => {
    const transactions = [
      spend("dinner", "2026-12-05", 30000),
      tx({ id: "p", date: "2026-12-09", amountCents: 10000, categoryId: "dining" }),
      spend("other", "2026-12-06", 1000),
    ];
    const snapshot = ledger({ transactions });
    expect(
      dayTransactions(snapshot, "2026-12-05")
        .map((t) => t.id)
        .sort(),
    ).toEqual(["dinner", "p"]);
    expect(dayTransactions(snapshot, "2026-12-09")).toEqual([]);
  });

  it("is empty for an empty snapshot", () => {
    expect(dayTransactions(ledger({}), "2026-12-05")).toEqual([]);
  });
});
