import { expect, it } from "vitest";
import {
  accountsResponse,
  holdingsResponse,
  transactionPages,
} from "../../../test/plaid/fixtures.ts";
import { mapAccounts, mapHoldings, mapTransaction, type PlaidTransaction } from "./map.ts";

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

it.each([
  ["posted, bought earlier", { authorized_date: "2030-03-08", date: "2030-03-10" }, "2030-03-08"],
  ["no purchase date", { authorized_date: null, date: "2030-03-10" }, "2030-03-10"],
  ["pending", { authorized_date: "2030-03-10", date: "2030-03-10", pending: true }, "2030-03-10"],
])("dates a row by when it was bought: %s", (_, over, date) => {
  const base = transactionPages[0]?.added[0] as PlaidTransaction;
  expect(mapTransaction({ ...base, ...over }).date).toBe(date);
});

it("keeps a holding's missing quantity or value unknown, also across lots", () => {
  const lot = { account_id: "a", security_id: "s", quantity: 1, institution_value: 5 };
  const of = (...lots: object[]) =>
    mapHoldings(lots as never, [])
      .get("plaid:a")
      ?.map((h) => [h.quantity, h.valueCents]);
  expect(of({ ...lot, quantity: null })).toEqual([[null, 500]]);
  expect(of({ ...lot, institution_value: null })).toEqual([[1, null]]);
  expect(of(lot, { ...lot, quantity: null, institution_value: undefined })).toEqual([[null, null]]);
});

it("marks a cash security with no ticker as a cash position", () => {
  const rows = mapHoldings(
    [{ account_id: "a", security_id: "c", quantity: 5, institution_value: 5 }],
    [{ security_id: "c", type: "cash", name: "U S Dollar" }],
  );
  expect(rows.get("plaid:a")?.map((h) => h.symbol)).toEqual(["CUR:USD"]);
});

it("marks a cash security named by its currency as a cash position", () => {
  const rows = mapHoldings(
    [{ account_id: "a", security_id: "c", quantity: -3, institution_value: -3 }],
    [{ security_id: "c", type: "cash", ticker_symbol: "USD" }],
  );
  expect(rows.get("plaid:a")?.map((h) => h.symbol)).toEqual(["CUR:USD"]);
});
