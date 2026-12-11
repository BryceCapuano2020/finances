import { expect, it } from "vitest";
import {
  accountsResponse,
  holdingsResponse,
  recurringResponse,
  transactionPages,
} from "../../../test/plaid/fixtures.ts";
import {
  mapAccounts,
  mapHoldings,
  mapRecurring,
  mapTransaction,
  type PlaidTransaction,
  pendingMoves,
} from "./map.ts";

const accounts = mapAccounts(accountsResponse.accounts, "Test Bank", "2030-11-10T00:00:00Z");

it("maps account types and makes credit and loan balances negative", () => {
  expect(accounts.map((a) => [a.id, a.type, a.balanceCents])).toEqual([
    ["plaid:acc_chk", "cash", 123456],
    ["plaid:acc_sav", "cash", 50000],
    ["plaid:acc_card", "credit", -32110],
    ["plaid:acc_loan", "loan", -500000],
    ["plaid:acc_brk", "investment", 200025],
    ["plaid:acc_misc", "other", 0],
  ]);
  expect(accounts[0]).toMatchObject({
    source: "plaid",
    externalId: "acc_chk",
    institution: "Test Bank",
    subtype: "checking",
    updatedAt: "2030-11-10T00:00:00Z",
  });
  expect(accounts[5]?.subtype).toBe("other");
});

it("flips the sign of transactions so expenses are negative", () => {
  const [expense, income, card] = [
    ...(transactionPages[0]?.added ?? []),
    ...(transactionPages[1]?.modified ?? []),
  ].map(mapTransaction);
  expect(expense).toEqual({
    id: "plaid:tx1",
    accountId: "plaid:acc_chk",
    date: "2030-11-02",
    amountCents: -1234,
    merchant: "Test Cafe",
    rawDescription: "TEST CAFE 123",
    categoryId: null,
    providerCategory: "FOOD_AND_DRINK_COFFEE",
    categoryConfidence: "very_high",
    logoUrl: "https://logos.example.test/cafe.png",
    counterparty: "Test Cafe Co",
    notes: "",
    pending: false,
    reviewed: false,
  });
  expect(income).toMatchObject({
    amountCents: 200000,
    merchant: "TEST EMPLOYER PAY",
    pending: true,
  });
  expect(income).not.toHaveProperty("providerCategory");
  expect(card?.amountCents).toBe(-10);
});

it("exposes the pending transaction a posted one replaces", () => {
  expect(pendingMoves([{ ...(transactionPages[1]?.modified[0] as PlaidTransaction) }])).toEqual([
    { from: "plaid:tx_pending", to: "plaid:tx3" },
  ]);
  expect(pendingMoves(transactionPages[0]?.added ?? [])).toEqual([]);
});

it("maps recurring streams, skipping unknown cadences and inactive streams", () => {
  expect(
    mapRecurring([...recurringResponse.inflow_streams, ...recurringResponse.outflow_streams]),
  ).toEqual([
    {
      id: "plaid:s_in",
      merchant: "Test Employer",
      cadence: "biweekly",
      amountCents: 200000,
      accountId: "plaid:acc_chk",
      categoryId: null,
      lastDate: "2030-11-03",
      nextDate: "2030-11-17",
    },
    {
      id: "plaid:s_out",
      merchant: "Test Stream",
      cadence: "monthly",
      amountCents: -999,
      accountId: "plaid:acc_chk",
      categoryId: null,
      lastDate: "2030-11-01",
      nextDate: "2030-12-01",
    },
  ]);
});

it("groups holdings per account and merges duplicate symbols", () => {
  const byAccount = mapHoldings(holdingsResponse.holdings, holdingsResponse.securities);
  expect([...byAccount.keys()]).toEqual(["plaid:acc_brk"]);
  expect(byAccount.get("plaid:acc_brk")).toEqual([
    {
      accountId: "plaid:acc_brk",
      symbol: "TST",
      quantity: 3,
      valueCents: 15050,
      costBasisCents: null,
    },
    {
      accountId: "plaid:acc_brk",
      symbol: "Bond Thing",
      quantity: 3,
      valueCents: 3000,
      costBasisCents: 2550,
    },
  ]);
});

it("maps every confidence level and omits missing merchant fields", () => {
  const base = transactionPages[0]?.added[0] as PlaidTransaction;
  const levels = ["VERY_HIGH", "HIGH", "MEDIUM", "LOW", "UNKNOWN"].map(
    (level) =>
      mapTransaction({
        ...base,
        personal_finance_category: { primary: "X", detailed: "X_Y", confidence_level: level },
      }).categoryConfidence,
  );
  expect(levels).toEqual(["very_high", "high", "medium", "low", "unknown"]);
  const bare = mapTransaction({
    ...base,
    logo_url: null,
    counterparties: [],
    personal_finance_category: { primary: "X", detailed: "X_Y" },
  });
  expect(bare).not.toHaveProperty("logoUrl");
  expect(bare).not.toHaveProperty("counterparty");
  expect(bare).not.toHaveProperty("categoryConfidence");
});
