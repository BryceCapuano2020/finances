import { describe, expect, it } from "vitest";
import { accountTieOut } from "./tie-out.ts";

const rows = [
  { date: "2030-03-01", amount_cents: -5_000, pending: false },
  { date: "2030-03-05", amount_cents: -1_250, pending: false },
  { date: "2030-03-06", amount_cents: 20_000, pending: false },
  { date: "2030-03-07", amount_cents: -900, pending: true },
];

describe("accountTieOut", () => {
  it("ties when the ledger balance plus later posted rows equals the bank balance", () => {
    expect(
      accountTieOut({
        account: "plaid:acct",
        since: "2030-03-01",
        ledger_cents: -40_000,
        bank_cents: -21_250,
        rows,
      }),
    ).toEqual({ account: "plaid:acct", ties: true, difference_cents: 0, pending_cents: -900 });
  });

  it("shows a doubled row as the difference", () => {
    expect(
      accountTieOut({
        account: "plaid:acct",
        since: "2030-03-01",
        ledger_cents: -40_000,
        bank_cents: -21_250,
        rows: [...rows, { date: "2030-03-05", amount_cents: -1_250, pending: false }],
      }),
    ).toEqual({ account: "plaid:acct", ties: false, difference_cents: 1_250, pending_cents: -900 });
  });

  it("ties when the bank balance already includes pending rows", () => {
    expect(
      accountTieOut({
        account: "plaid:acct",
        since: "2030-03-01",
        ledger_cents: -40_000,
        bank_cents: -22_150,
        rows,
      }),
    ).toEqual({ account: "plaid:acct", ties: true, difference_cents: 0, pending_cents: -900 });
  });

  it("does not tie when neither reading closes the gap", () => {
    expect(
      accountTieOut({
        account: "plaid:acct",
        since: "2030-03-01",
        ledger_cents: -40_000,
        bank_cents: -20_000,
        rows,
      }),
    ).toEqual({ account: "plaid:acct", ties: false, difference_cents: 1_250, pending_cents: -900 });
  });
});
