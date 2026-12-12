import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { investmentFlows, mapFlow, type PlaidInvestmentTransaction, saveFlows } from "./flows.ts";

const tx = (
  type: string,
  subtype: string,
  amount: number | null,
  quantity: number | null = 0,
): PlaidInvestmentTransaction => ({
  investment_transaction_id: `${type}-${subtype}`,
  account_id: "a1",
  date: "2030-10-05",
  amount,
  quantity,
  type,
  subtype,
});

const table: [string, string, number | null, number | null, number | null][] = [
  ["cash", "contribution", -500, 0, 50000],
  ["cash", "deposit", -20.25, 0, 2025],
  ["cash", "withdrawal", 100, 0, -10000],
  ["cash", "distribution", 40, 0, -4000],
  ["transfer", "transfer", 300, 3, 30000],
  ["transfer", "transfer", -300, -3, -30000],
  ["transfer", "transfer", null, 3, null],
  ["cash", "dividend", -5, 0, null],
  ["cash", "interest", -1, 0, null],
  ["cash", "qualified dividend", -2, 0, null],
  ["buy", "buy", 400, 5, null],
  ["buy", "dividend reinvestment", 4, 1, null],
  ["sell", "sell", -400, -5, null],
  ["fee", "account fee", 10, 0, null],
  ["cancel", "buy", 400, 5, null],
  ["transfer", "split", 0, 2, null],
];

it.each(table)(
  "%s / %s (amount %s, quantity %s) gives %s",
  (type, subtype, amount, quantity, cents) => {
    const flow = mapFlow(tx(type, subtype, amount, quantity));
    expect(flow?.amountCents ?? null).toBe(cents);
  },
);

it("prefixes ids and stores flows idempotently in a date range", async () => {
  const db = testD1();
  const rows = [mapFlow(tx("cash", "contribution", -500)), mapFlow(tx("cash", "withdrawal", 100))];
  const flows = rows.flatMap((r) => (r ? [r] : []));
  await saveFlows(db, flows);
  await saveFlows(db, flows);
  expect(flows[0]?.plaidId).toBe("plaid:cash-contribution");
  expect(await investmentFlows(db, "2030-10-01", "2030-10-31")).toHaveLength(2);
  expect(await investmentFlows(db, "2030-11-01", "2030-11-30")).toEqual([]);
});
