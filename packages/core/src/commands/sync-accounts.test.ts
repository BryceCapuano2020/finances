import { describe, expect, it } from "vitest";
import { memoryStore } from "../sync/testkit.ts";
import type { BankAccount } from "../sync/types.ts";
import { syncAccounts } from "./sync-accounts.ts";

const bank = (over: Partial<BankAccount> = {}): BankAccount => ({
  id: "plaid:acct",
  external_id: "ext1",
  name: "Rewards Card",
  official_name: null,
  institution: "Sample Bank",
  type: "credit",
  subtype: "credit card",
  mask: "4821",
  balance_cents: -41_200,
  ...over,
});

describe("sync_accounts", () => {
  it("adds a new account with no user state", () => {
    const s = memoryStore();
    s.run(syncAccounts, { item_id: "item1", accounts: [bank()] }, "2030-04-01T09:00:00Z");
    expect(s.get("accounts", { id: "plaid:acct" })).toMatchObject({
      source: "plaid",
      balance_cents: -41_200,
      user_name: null,
      hidden: 0,
      updated_at: "2030-04-01T09:00:00Z",
    });
  });

  it("stores available balance, credit limit and the persistent id", () => {
    const s = memoryStore();
    const extra = {
      available_cents: 58_800,
      credit_limit_cents: 100_000,
      persistent_account_id: "p1",
    };
    s.run(syncAccounts, { item_id: "item1", accounts: [bank(extra)] });
    expect(s.get("accounts", { id: "plaid:acct" })).toMatchObject(extra);
    s.run(syncAccounts, {
      item_id: "item1",
      accounts: [bank({ ...extra, available_cents: 50_000 })],
    });
    expect(s.get("accounts", { id: "plaid:acct" })).toMatchObject({ available_cents: 50_000 });
  });

  it("updates provider fields and never user fields", () => {
    const s = memoryStore({
      accounts: [{ ...bank(), source: "plaid", user_name: "Mine", hidden: 1 }],
    });
    s.run(syncAccounts, { item_id: "item1", accounts: [bank({ balance_cents: -1_000 })] });
    expect(s.get("accounts", { id: "plaid:acct" })).toMatchObject({
      balance_cents: -1_000,
      user_name: "Mine",
      hidden: 1,
    });
    expect(
      s.plan(syncAccounts, { item_id: "item1", accounts: [bank({ balance_cents: -1_000 })] }),
    ).toEqual([]);
  });
});
