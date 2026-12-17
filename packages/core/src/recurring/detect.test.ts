import { describe, expect, it } from "vitest";
import type { Category, Transaction } from "../domain.ts";
import { category, emptySnapshot, tx, withSnapshot } from "../insights/testkit.ts";
import {
  chargeStream,
  chargeStreamKey,
  detectRecurring,
  streamKey,
  toRecurringStream,
} from "./index.ts";

const rent = category({ id: "rent", name: "Rent", variability: "fixed" });

const bill = (
  id: string,
  date: string,
  cents = 150000,
  over: Partial<Transaction> = {},
): Transaction =>
  tx({ id, date, amountCents: -cents, merchant: "Rent Co", categoryId: "rent", ...over });

const monthly = (dates = ["2026-09-01", "2026-10-01", "2026-11-01"], cents = 150000) =>
  dates.map((d, i) => bill(`b${i}`, d, cents));

const run = (
  transactions: Transaction[],
  today = "2026-11-20",
  categories: Category[] = [rent],
  marks = {},
) => detectRecurring(withSnapshot({ categories, transactions }), today, marks);

describe("detectRecurring", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(detectRecurring(emptySnapshot(), "2026-12-01")).toEqual([]);
  });

  it("detects a monthly bill", () => {
    expect(run(monthly())).toEqual([
      {
        key: "rent co|rent",
        merchant: "Rent Co",
        categoryId: "rent",
        accountId: "a1",
        cadence: "monthly",
        typicalAmountCents: 150000,
        lastDate: "2026-11-01",
        nextDue: "2026-12-01",
        status: "paid",
        daysUntilDue: 11,
        confirmed: false,
      },
    ]);
  });

  it("needs at least three occurrences", () => {
    expect(run(monthly(["2026-10-01", "2026-11-01"]))).toEqual([]);
  });

  it("ignores pending rows and inflows", () => {
    const rows = [...monthly(), bill("p", "2026-12-01", 150000, { pending: true })];
    expect(run(rows, "2026-12-02")[0]?.lastDate).toBe("2026-11-01");
    const refunds = monthly().map((t) => ({ ...t, amountCents: 150000 }));
    expect(run(refunds)).toEqual([]);
  });

  it("detects weekly, biweekly and annual cadences", () => {
    const weekly = ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"];
    expect(run(monthly(weekly))[0]?.cadence).toBe("weekly");
    const biweekly = ["2026-10-02", "2026-10-16", "2026-10-30", "2026-11-13"];
    expect(run(monthly(biweekly))[0]?.cadence).toBe("biweekly");
    const annual = ["2024-03-10", "2025-03-11", "2026-03-10"];
    expect(run(monthly(annual), "2026-06-01")[0]?.cadence).toBe("annual");
  });

  it("rejects irregular intervals", () => {
    expect(run(monthly(["2026-08-01", "2026-09-20", "2026-11-01"]))).toEqual([]);
  });

  it("accepts monthly drift inside 20 percent", () => {
    expect(run(monthly(["2026-09-03", "2026-09-30", "2026-10-31"]))).toHaveLength(1);
  });

  it("allows only the last amount to leave the 10 percent band", () => {
    const earlyOutlier = [
      bill("a", "2026-09-01", 200000),
      bill("b", "2026-10-01"),
      bill("c", "2026-11-01"),
    ];
    expect(run(earlyOutlier)).toEqual([]);
    const within = [
      bill("a", "2026-09-01", 150000),
      bill("b", "2026-10-01", 160000),
      bill("c", "2026-11-01", 140000),
    ];
    expect(run(within)).toHaveLength(1);
  });

  it("uses the median as the typical amount", () => {
    const rows = [
      bill("a", "2026-09-01", 100000),
      bill("b", "2026-10-01", 104000),
      bill("c", "2026-11-01", 102000),
    ];
    expect(run(rows)[0]?.typicalAmountCents).toBe(102000);
  });

  describe("categories", () => {
    const named = (name: string, over: Partial<Category> = {}) =>
      category({ id: "rent", name, kind: "expense", variability: "flexible", ...over });

    it("accepts bill-like names and fixed variability", () => {
      for (const name of [
        "Internet",
        "Gas & Electric Utilities",
        "Insurance",
        "Subscriptions",
        "Gym",
        "Phone",
      ]) {
        expect(run(monthly(), "2026-11-20", [named(name)])).toHaveLength(1);
      }
      expect(run(monthly(), "2026-11-20", [named("Stuff", { variability: "fixed" })])).toHaveLength(
        1,
      );
    });

    it("rejects food, shopping, transfers and generic flexible categories", () => {
      for (const name of ["Groceries", "Restaurants", "Dining out", "Shopping"]) {
        expect(run(monthly(), "2026-11-20", [named(name, { variability: "fixed" })])).toEqual([]);
      }
      expect(run(monthly(), "2026-11-20", [named("Misc")])).toEqual([]);
      expect(run(monthly(), "2026-11-20", [named("Rent", { kind: "transfer" })])).toEqual([]);
    });

    it("ignores uncategorized rows", () => {
      expect(run(monthly().map((t) => ({ ...t, categoryId: null })))).toEqual([]);
    });
  });

  describe("status", () => {
    const series = (dates: string[]) => dates.map((d, i) => bill(`s${i}`, d));
    const status = (dates: string[], today: string) => run(series(dates), today)[0];

    it("is due with the days until the next date", () => {
      const s = status(["2026-09-15", "2026-10-15", "2026-11-15"], "2026-12-03");
      expect(s?.status).toBe("due");
      expect(s?.daysUntilDue).toBe(12);
    });

    it("stays due through the 3 day grace and is late after", () => {
      const dates = ["2026-08-01", "2026-09-01", "2026-10-01"];
      expect(status(dates, "2026-11-04")?.status).toBe("due");
      expect(status(dates, "2026-11-04")?.daysUntilDue).toBe(-3);
      expect(status(dates, "2026-11-05")?.status).toBe("late");
    });

    it("is stopped after two missed periods", () => {
      const dates = ["2026-08-01", "2026-09-01", "2026-10-01"];
      expect(status(dates, "2026-12-04")?.status).toBe("late");
      expect(status(dates, "2026-12-05")?.status).toBe("stopped");
    });

    it("is changed when the last amount is off by more than 10 percent", () => {
      const rows = [
        bill("a", "2026-09-01"),
        bill("b", "2026-10-01"),
        bill("c", "2026-11-01", 165001),
      ];
      expect(run(rows)[0]?.status).toBe("changed");
      const edge = [
        bill("a", "2026-09-01"),
        bill("b", "2026-10-01"),
        bill("c", "2026-11-01", 165000),
      ];
      expect(run(edge)[0]?.status).toBe("paid");
    });
  });

  describe("confirmations", () => {
    it("builds a key from merchant and category", () => {
      expect(streamKey("  Rent   CO ", "rent")).toBe("rent co|rent");
      expect(streamKey("X", null)).toBe("x|");
    });

    it("keeps rejected streams flagged, so a dismissal outlasts the next sync", () => {
      const [stream] = run(monthly(), "2026-11-20", [rent], { rejected: ["rent co|rent"] });
      expect(stream?.rejected).toBe(true);
      expect(run(monthly())[0]?.rejected).toBeUndefined();
    });

    it("builds a confirmed stream from a single charge, monthly", () => {
      const misc = category({ id: "rent", name: "Misc" });
      const one = [bill("b0", "2026-11-03", 1299)];
      expect(run(one, "2026-11-20", [misc])).toEqual([]);
      const [stream] = run(one, "2026-11-20", [misc], { confirmed: ["rent co|rent"] });
      expect(stream).toMatchObject({
        cadence: "monthly",
        typicalAmountCents: 1299,
        lastDate: "2026-11-03",
        nextDue: "2026-12-03",
        confirmed: true,
      });
    });

    it("keeps a confirmed stream whose only charge is still pending", () => {
      const pending = [bill("b0", "2026-11-03", 1299, { pending: true })];
      const misc = category({ id: "rent", name: "Misc" });
      expect(run(pending, "2026-11-20", [misc])).toEqual([]);
      const [stream] = run(pending, "2026-11-20", [misc], { confirmed: ["rent co|rent"] });
      expect(stream).toMatchObject({ lastDate: "2026-11-03", confirmed: true });
    });

    it("builds a confirmed stream from two charges", () => {
      const two = monthly(["2026-10-01", "2026-11-01"]);
      const [stream] = run(two, "2026-11-20", [rent], { confirmed: ["rent co|rent"] });
      expect(stream).toMatchObject({ cadence: "monthly", nextDue: "2026-12-01" });
    });

    it("flags confirmed streams and lets them skip the category test", () => {
      const misc = category({ id: "rent", name: "Misc" });
      expect(run(monthly(), "2026-11-20", [misc])).toEqual([]);
      const [stream] = run(monthly(), "2026-11-20", [misc], { confirmed: ["rent co|rent"] });
      expect(stream?.confirmed).toBe(true);
    });

    it("never lets a confirmation revive a transfer category", () => {
      const transfer = category({ id: "rent", name: "Rent", kind: "transfer" });
      expect(run(monthly(), "2026-11-20", [transfer], { confirmed: ["rent co|rent"] })).toEqual([]);
    });
  });

  it("makes a monthly stream from one charge, keyed as detection keys it", () => {
    const charge = bill("c", "2026-11-03", 1299);
    expect(chargeStream(charge, "2026-11-20")).toEqual({
      id: chargeStreamKey(charge),
      merchant: "Rent Co",
      cadence: "monthly",
      amountCents: -1299,
      accountId: "a1",
      categoryId: "rent",
      lastDate: "2026-11-03",
      nextDate: "2026-12-03",
    });
    expect(chargeStreamKey(charge)).toBe("rent co|rent");
    expect(chargeStream({ ...charge, amountCents: 1299 }, "2026-11-20")).toBeNull();
    expect(chargeStream({ ...charge, categoryId: null }, "2026-11-20")).toBeNull();
  });

  it("maps a stream onto the domain RecurringStream", () => {
    const [stream] = run(monthly());
    expect(stream && toRecurringStream(stream)).toEqual({
      id: "rent co|rent",
      merchant: "Rent Co",
      cadence: "monthly",
      amountCents: -150000,
      accountId: "a1",
      categoryId: "rent",
      lastDate: "2026-11-01",
      nextDate: "2026-12-01",
    });
  });
});
