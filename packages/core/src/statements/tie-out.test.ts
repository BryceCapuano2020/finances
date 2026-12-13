import { expect, it } from "vitest";
import { owedStatement, tieOut } from "./tie-out.ts";
import type { Statement, StatementTransaction } from "./types.ts";

const base: Statement = {
  accountId: "acct-1",
  start: "2030-01-01",
  end: "2030-01-31",
  openingCents: 100_00,
  closingCents: 80_00,
  transactions: [
    { date: "2030-01-05", amountCents: -50_00, description: "Groceries" },
    { date: "2030-01-10", amountCents: 30_00, description: "Refund" },
    { date: "2030-01-20", amountCents: -100_00, description: "Rent share" },
    { date: "2030-01-25", amountCents: 100_00, description: "Pay" },
  ],
};

it("ties when opening plus transactions equals closing", () => {
  expect(tieOut(base)).toEqual({ ties: true, differenceCents: 0, hints: [] });
});

it("reports a missing row as a difference equal to its amount", () => {
  const missing = {
    ...base,
    transactions: base.transactions.filter((t) => t.amountCents !== -50_00),
  };
  const result = tieOut(missing);
  expect(result.ties).toBe(false);
  expect(result.differenceCents).toBe(-50_00);
  expect(result.hints).toEqual([]);
});

it("hints at a duplicated row", () => {
  const dup = {
    ...base,
    transactions: [...base.transactions, base.transactions[0] as StatementTransaction],
  };
  const result = tieOut(dup);
  expect(result.differenceCents).toBe(50_00);
  expect(result.hints).toContainEqual({ kind: "duplicate-row", description: "Groceries" });
});

it("hints at a flipped sign", () => {
  const flipped = {
    ...base,
    transactions: base.transactions.map((t) =>
      t.amountCents === -50_00 ? { ...t, amountCents: 50_00 } : t,
    ),
  };
  const result = tieOut(flipped);
  expect(result.differenceCents).toBe(-100_00);
  expect(result.hints).toContainEqual({ kind: "flipped-sign", description: "Groceries" });
});

it("ties an empty statement only when balances match", () => {
  const empty = { ...base, transactions: [], closingCents: base.openingCents };
  expect(tieOut(empty).ties).toBe(true);
  expect(tieOut({ ...empty, closingCents: 150_00 })).toMatchObject({
    ties: false,
    differenceCents: 50_00,
  });
});

it("ties a credit card statement printed as amounts owed", () => {
  const card = owedStatement({
    accountId: "card-1",
    start: "2030-01-01",
    end: "2030-01-31",
    openingCents: 200_00,
    closingCents: 230_00,
    transactions: [
      { date: "2030-01-03", amountCents: -80_00, description: "Charge" },
      { date: "2030-01-15", amountCents: 50_00, description: "Payment" },
    ],
  });
  expect(card.openingCents).toBe(-200_00);
  expect(tieOut(card).ties).toBe(true);
});
