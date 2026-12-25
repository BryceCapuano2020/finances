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

it("leaves a holding in another currency unknown instead of reading it as dollars", () => {
  const rows = mapHoldings(
    [
      {
        account_id: "a",
        security_id: "s",
        quantity: 10,
        institution_value: 1000,
        cost_basis: 800,
        iso_currency_code: "CAD",
      },
    ],
    [{ security_id: "s", ticker_symbol: "TST.TO" }],
  );
  expect(rows.get("plaid:a")).toMatchObject([
    { symbol: "TST.TO", quantity: 10, valueCents: null, costBasisCents: null },
  ]);
});

it("never names a holding by its security id", () => {
  const rows = mapHoldings(
    ["x1", "x2"].map((id) => ({
      account_id: "a",
      security_id: id,
      quantity: 1,
      institution_value: 5,
    })),
    [{ security_id: "x1", ticker_symbol: null, name: null }],
  );
  expect(rows.get("plaid:a")?.map((h) => h.symbol)).toEqual([
    "Unnamed holding",
    "Unnamed holding 2",
  ]);
});

it("keeps foreign cash as a cash position with no dollar value", () => {
  const rows = mapHoldings(
    [
      {
        account_id: "a",
        security_id: "c",
        quantity: -5,
        institution_value: -5,
        iso_currency_code: "CAD",
      },
    ],
    [{ security_id: "c", ticker_symbol: "CUR:CAD", type: "cash", iso_currency_code: "CAD" }],
  );
  expect(rows.get("plaid:a")).toMatchObject([
    { symbol: "CUR:CAD", quantity: -5, valueCents: null },
  ]);
});

it("reads a blank ticker as no ticker", () => {
  const rows = mapHoldings(
    [{ account_id: "a", security_id: "f", quantity: 1, institution_value: 5 }],
    [{ security_id: "f", ticker_symbol: "", name: "Fund" }],
  );
  expect(rows.get("plaid:a")?.map((h) => h.symbol)).toEqual(["Fund"]);
});

it("gives an unnamed holding the same placeholder whatever order the bank answers in", () => {
  const held = ["x1", "x2"].map((id, i) => ({
    account_id: "a",
    security_id: id,
    quantity: i + 1,
    institution_value: 5,
  }));
  const named = (rows: typeof held) =>
    mapHoldings(rows, [])
      .get("plaid:a")
      ?.map((h) => `${h.symbol}: ${h.quantity}`)
      .sort();
  expect(named([...held].reverse())).toEqual(named(held));
});

it("shows an option by the bank's name for it, with the code only to tell two apart", () => {
  const option = (id: string, name: string | null) => ({
    security_id: id,
    type: "derivative",
    ticker_symbol: id,
    name,
  });
  const securities = [
    option("TST301220P00100000", "TST Dec 2030 100 Put"),
    option("TST301220C00100000", "TST Option"),
    option("TST301220C00200000", "TST Option"),
    option("TST301220C00300000", null),
  ];
  const rows = mapHoldings(
    securities.map((s) => ({
      account_id: "a",
      security_id: s.security_id,
      quantity: -1,
      institution_value: -5,
    })),
    securities,
  );
  expect(
    rows
      .get("plaid:a")
      ?.map((h) => h.symbol)
      .sort(),
  ).toEqual([
    "TST Dec 2030 100 Put",
    "TST Option TST301220C00100000",
    "TST Option TST301220C00200000",
    "TST301220C00300000",
  ]);
});

it("reads a blank name as no name", () => {
  const rows = mapHoldings(
    [{ account_id: "a", security_id: "o", quantity: -1, institution_value: -5 }],
    [{ security_id: "o", type: "derivative", ticker_symbol: "TST301220P00100000", name: "  " }],
  );
  expect(rows.get("plaid:a")?.map((h) => h.symbol)).toEqual(["TST301220P00100000"]);
});
