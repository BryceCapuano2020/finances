import { expect, test } from "vitest";
import type { Transaction } from "../domain.ts";
import { previousAmountCents } from "./recurring.ts";

const stream = { payees: ["Streamly"], accountId: "a1", amountCents: -1_599 };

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
