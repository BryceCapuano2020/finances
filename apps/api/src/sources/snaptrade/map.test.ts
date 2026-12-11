import { expect, it } from "vitest";
import { mapAccount, mapPositions } from "./map.ts";

const now = "2026-01-02T03:04:05.000Z";

it("maps an investment account to cents", () => {
  expect(
    mapAccount(
      {
        kind: "investment",
        id: "abc",
        display_name: "Brokerage One",
        raw_type: "Margin",
        net_value: { amount: 1234.565, currency: "USD" },
      },
      now,
    ),
  ).toEqual({
    id: "snaptrade:abc",
    source: "snaptrade",
    externalId: "abc",
    name: "Brokerage One",
    institution: "SnapTrade",
    type: "investment",
    subtype: "Margin",
    balanceCents: 123457,
    updatedAt: now,
  });
});

it("handles missing names, types and values", () => {
  const a = mapAccount(
    { kind: "investment", id: "x", display_name: null, raw_type: null, net_value: null },
    now,
  );
  expect(a).toMatchObject({ name: "Account x", subtype: "", balanceCents: 0 });
});

it("maps positions, merges duplicates and skips cash and options", () => {
  const holdings = mapPositions("snaptrade:abc", [
    { instrument: { kind: "stock", symbol: "AAA" }, units: "10.5", price: "100", cost_basis: "80" },
    { instrument: { kind: "etf", symbol: "BBB" }, units: "2", price: "50.25", cost_basis: null },
    { instrument: { kind: "etf", symbol: "BBB" }, units: "1", price: "50.25", cost_basis: null },
    { instrument: { kind: "cash", symbol: "USD" }, units: "5", price: "1", cost_basis: null },
    {
      instrument: { kind: "option", symbol: "AAA 260101C1" },
      units: "1",
      price: "2",
      cost_basis: "1",
    },
    { instrument: { kind: "stock", symbol: "CCC" }, units: null, price: null, cost_basis: null },
  ]);
  expect(holdings).toEqual([
    {
      accountId: "snaptrade:abc",
      symbol: "AAA",
      quantity: 10.5,
      valueCents: 105000,
      costBasisCents: 84000,
    },
    {
      accountId: "snaptrade:abc",
      symbol: "BBB",
      quantity: 3,
      valueCents: 15075,
      costBasisCents: null,
    },
    { accountId: "snaptrade:abc", symbol: "CCC", quantity: 0, valueCents: 0, costBasisCents: null },
  ]);
});
