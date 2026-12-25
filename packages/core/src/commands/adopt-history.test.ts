import { describe, expect, it } from "vitest";
import { bankRow, ledgerRow, memoryStore } from "../sync/testkit.ts";
import { adoptHistory } from "./adopt-history.ts";

const MONARCH = "monarch:card";
const PLAID = "plaid:acct";

const ledger = () =>
  memoryStore({
    accounts: [
      {
        id: MONARCH,
        name: "Card (...4821)",
        user_name: "Everyday Card",
        hidden: 1,
        closed_on: null,
      },
      { id: PLAID, name: "Rewards Card", user_name: null, hidden: 0, closed_on: null },
      { id: "cash", name: "Checking", user_name: null, hidden: 0, closed_on: null },
    ],
    account_balances: [
      { account_id: MONARCH, date: "2030-03-01", balance_cents: -40_000 },
      { account_id: MONARCH, date: "2030-03-02", balance_cents: -41_250 },
      { account_id: PLAID, date: "2030-03-02", balance_cents: -41_200 },
    ],
    transactions: [
      ledgerRow({
        id: "monarch:t1",
        account_id: MONARCH,
        merchant: "Corner Market Renamed",
        category_id: "groceries",
        notes: "weekly shop",
        reviewed: 1,
      }),
      ledgerRow({ id: "monarch:t2", account_id: MONARCH, date: "2030-02-10", merchant: "Gym" }),
      ledgerRow({ id: "monarch:t5", account_id: MONARCH, date: "2029-06-10", merchant: "Pool" }),
      ledgerRow({
        id: "cash:t9",
        account_id: "cash",
        amount_cents: 1_250,
        merchant: "Card payment",
      }),
    ],
    transaction_overrides: [{ transaction_id: "monarch:t1", category_id: "groceries", notes: "o" }],
    transaction_tags: [{ transaction_id: "monarch:t1", tag_ids: ["home"] }],
    transfer_pairs: [
      { id: "tp1", out_id: "cash:t9", in_id: "monarch:t1", confirmed: 1, dismissed: 0 },
    ],
    payback_links: [
      { id: "pl1", charge_id: "monarch:t1", payback_id: "cash:t9", confirmed: 1, dismissed: 0 },
    ],
  });

const input = {
  plaid_account: PLAID,
  monarch_account: MONARCH,
  balance_dates: ["2030-03-01", "2030-03-02"],
  plaid_rows: [
    bankRow({ id: "plaid:t1", date: "2030-03-03", merchant: "CORNER MARKET" }),
    bankRow({ id: "plaid:t3", date: "2030-03-05", amount_cents: -700, merchant: "Bus Line" }),
    bankRow({ id: "plaid:t0", date: "2029-11-05", amount_cents: -300, merchant: "Cafe" }),
  ],
  pairs: [{ plaid_id: "plaid:t1", monarch_id: "monarch:t1" }],
  unmatched_monarch: ["monarch:t2"],
  moved_monarch: ["monarch:t5"],
  unmatched_plaid: ["plaid:t3"],
  pair_ids: ["tp1"],
  link_ids: ["pl1"],
};

describe("adopt_history", () => {
  it("re-keys the account and closes the tombstone", () => {
    const store = ledger();
    store.run(adoptHistory, input, "2030-04-01T09:00:00Z");
    expect(store.get("accounts", { id: PLAID })).toMatchObject({
      user_name: "Everyday Card",
      hidden: 1,
    });
    expect(store.get("accounts", { id: MONARCH })).toMatchObject({ closed_on: "2030-04-01" });
    expect(store.rows("account_balances")).toEqual([
      { account_id: PLAID, date: "2030-03-02", balance_cents: -41_200 },
      { account_id: PLAID, date: "2030-03-01", balance_cents: -40_000 },
    ]);
  });

  it("adopts each matched pair with every piece of user state", () => {
    const store = ledger();
    store.run(adoptHistory, input);
    expect(store.get("transactions", { id: "monarch:t1" })).toBeNull();
    expect(store.get("transactions", { id: "plaid:t1" })).toMatchObject({
      account_id: PLAID,
      date: "2030-03-03",
      raw_description: "CORNER MARKET 12",
      merchant: "Corner Market Renamed",
      category_id: "groceries",
      notes: "weekly shop",
      reviewed: 1,
    });
    expect(store.get("transaction_overrides", { transaction_id: "plaid:t1" })).toMatchObject({
      notes: "o",
    });
    expect(store.get("transaction_tags", { transaction_id: "plaid:t1" })).toEqual({
      tag_ids: ["home"],
    });
    expect(store.get("transfer_pairs", { id: "tp1" })).toMatchObject({ in_id: "plaid:t1" });
    expect(store.get("payback_links", { id: "pl1" })).toMatchObject({ charge_id: "plaid:t1" });
  });

  it("keeps unmatched rows on both sides and flags them", () => {
    const store = ledger();
    store.run(adoptHistory, input);
    expect(store.get("transactions", { id: "monarch:t2" })).toMatchObject({ account_id: PLAID });
    expect(store.get("transactions", { id: "plaid:t3" })).toMatchObject({ category_id: null });
    expect(store.rows("transaction_flags")).toEqual([
      { transaction_id: "plaid:t3", reason: "unmatched" },
      { transaction_id: "monarch:t2", reason: "unmatched" },
    ]);
  });

  it("adds older bank rows as history without a flag", () => {
    const store = ledger();
    store.run(adoptHistory, input);
    expect(store.get("transactions", { id: "plaid:t0" })).toMatchObject({ account_id: PLAID });
    expect(store.get("transaction_flags", { transaction_id: "plaid:t0" })).toBeNull();
  });

  it("moves Monarch rows older than the bank's history without a flag", () => {
    const store = ledger();
    store.run(adoptHistory, input);
    expect(store.get("transactions", { id: "monarch:t5" })).toMatchObject({ account_id: PLAID });
    expect(store.get("transaction_flags", { transaction_id: "monarch:t5" })).toBeNull();
  });

  it("plans nothing when replayed", () => {
    const store = ledger();
    store.run(adoptHistory, input);
    expect(store.plan(adoptHistory, input, "2030-05-01T00:00:00Z")).toEqual([]);
  });

  it("refuses a pair whose bank row is not in the input", () => {
    const store = ledger();
    const bad = { ...input, pairs: [{ plaid_id: "plaid:x", monarch_id: "monarch:t1" }] };
    expect(() => store.plan(adoptHistory, bad)).toThrow("plaid:x");
  });

  it("refuses a row used twice", () => {
    const store = ledger();
    const bad = {
      ...input,
      pairs: [
        { plaid_id: "plaid:t1", monarch_id: "monarch:t1" },
        { plaid_id: "plaid:t3", monarch_id: "monarch:t1" },
      ],
      unmatched_plaid: [],
    };
    expect(() => store.plan(adoptHistory, bad)).toThrow("once");
  });

  it("refuses a missing account", () => {
    expect(() => memoryStore().plan(adoptHistory, input)).toThrow("account not found");
  });

  it("keeps the history's last balance when the bank has given none", () => {
    const store = ledger();
    Object.assign(store.get("accounts", { id: MONARCH }) ?? {}, {
      balance_cents: -41_250,
      updated_at: "2030-03-02T12:00:00Z",
    });
    Object.assign(store.get("accounts", { id: PLAID }) ?? {}, {
      balance_cents: 0,
      balance_missing: "never",
    });
    store.run(adoptHistory, input);
    expect(store.get("accounts", { id: PLAID })).toMatchObject({
      balance_cents: -41_250,
      balance_missing: "stale",
      updated_at: "2030-03-02T12:00:00Z",
    });
  });
});
