import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { historyStart } from "../agent/usual.ts";
import { windowed } from "../budget/older.ts";
import { demoSnapshot } from "../demo/index.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { holds } from "../testkit/snapshot.ts";
import { personStartKnown, personSummary } from "./index.ts";

const base = demoSnapshot();
const TODAY = "2031-02-01";
const NAME = "jane sample";
const template = base.transactions[0] as Transaction;
const history = (rows: [date: string, cents: number][]): Snapshot => ({
  ...base,
  asOf: TODAY,
  transactions: rows.map(([date, amountCents], i) => ({
    ...template,
    id: `p${i}`,
    date,
    amountCents,
    merchant: "Venmo",
    rawDescription: "VENMO PAYMENT JANE SAMPLE",
    notes: "",
    categoryId: null,
    pending: false,
  })),
  transferPairs: [],
  paybackLinks: [],
  rules: [],
});
const averages = (snapshot: Snapshot) => {
  const { averageInCents, averageOutCents } = personSummary(snapshot, NAME, TODAY);
  return { averageInCents, averageOutCents };
};

const day = fc
  .record({ year: fc.integer({ min: 2028, max: 2031 }), month: fc.integer({ min: 1, max: 12 }) })
  .map(({ year, month }) => `${year}-${String(month).padStart(2, "0")}-01`)
  .filter((date) => date <= TODAY);
const rows = fc.array(fc.tuple(day, fc.integer({ min: -9000, max: 9000 }).filter(Boolean)), {
  maxLength: 30,
});

describe("personStartKnown", () => {
  test("loaded rows that start late do not stand for the first payment", () => {
    const full = history([
      ["2029-01-05", 1200],
      ["2030-11-05", 6600],
      ["2030-12-05", 6600],
      ["2031-01-05", 6600],
    ]);
    const loaded = windowed(full, historyStart(TODAY));
    expect(averages(loaded)).toEqual({ averageInCents: null, averageOutCents: null });
    expect(averages(full).averageInCents).not.toBeNull();
    expect(personStartKnown(loaded, NAME, TODAY)).toBe(false);
    expect(personStartKnown(full, NAME, TODAY)).toBe(true);
  });
});

describe("an average from any loaded window", () => {
  test("is the one of all history, or none", () => {
    holds(fc.tuple(rows, day), ([made, cut]) => {
      const full = history(made);
      const loaded = windowed(full, cut < historyStart(TODAY) ? cut : historyStart(TODAY));
      const shown = averages(loaded);
      if (personStartKnown(loaded, NAME, TODAY)) expect(shown).toEqual(averages(full));
      else expect(shown).toEqual({ averageInCents: null, averageOutCents: null });
    });
  });
});
