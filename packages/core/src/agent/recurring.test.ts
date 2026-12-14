import { expect, test } from "vitest";
import type { RecurringStream, Transaction } from "../domain.ts";
import { previousAmountCents, yearlyCents } from "./recurring.ts";

const stream: RecurringStream = {
  id: "s1",
  merchant: "Streamly",
  cadence: "monthly",
  amountCents: -1_599,
  accountId: "a1",
  categoryId: null,
  lastDate: "2030-12-01",
  nextDate: "2031-01-01",
};

const tx = (id: string, date: string, amountCents: number, merchant = "Streamly"): Transaction => ({
  id,
  accountId: "a1",
  date,
  amountCents,
  merchant,
  rawDescription: merchant,
  categoryId: null,
  notes: "",
  pending: false,
  reviewed: true,
});

test("finds the amount before the latest change", () => {
  const history = [
    tx("1", "2030-10-01", -1_299),
    tx("2", "2030-11-01", -1_299),
    tx("3", "2030-12-01", -1_599),
  ];
  expect(previousAmountCents(stream, history)).toBe(-1_299);
});

test("returns null when the charge never changed or has no history", () => {
  expect(
    previousAmountCents(stream, [tx("1", "2030-11-01", -1_599), tx("2", "2030-12-01", -1_599)]),
  ).toBeNull();
  expect(previousAmountCents(stream, [])).toBeNull();
});

test("ignores other merchants", () => {
  expect(
    previousAmountCents(stream, [
      tx("1", "2030-12-01", -1_599),
      tx("2", "2030-11-01", -999, "Other"),
    ]),
  ).toBeNull();
});

test("prices a charge for a year from its cadence", () => {
  expect(yearlyCents(stream)).toBe(-1_599 * 12);
  expect(yearlyCents({ cadence: "weekly", amountCents: -100 })).toBe(-5_200);
  expect(yearlyCents({ cadence: "annual", amountCents: -9_900 })).toBe(-9_900);
});
