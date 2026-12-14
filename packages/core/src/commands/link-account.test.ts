import { describe, expect, it } from "vitest";
import { memoryStore } from "../sync/testkit.ts";
import { linkAccount } from "./link-account.ts";

const store = () => memoryStore({ accounts: [{ id: "plaid:acct" }, { id: "monarch:card" }] });

const input = { plaid_account: "plaid:acct", item_id: "item1", monarch_account: "monarch:card" };

describe("link_account", () => {
  it("records the confirmed link", () => {
    const s = store();
    s.run(linkAccount, input, "2030-04-01T09:00:00Z");
    expect(s.get("plaid_account_links", { plaid_account_id: "plaid:acct" })).toEqual({
      plaid_account_id: "plaid:acct",
      item_id: "item1",
      monarch_account_id: "monarch:card",
      confirmed_at: "2030-04-01T09:00:00Z",
    });
    expect(s.plan(linkAccount, input, "2030-05-01T00:00:00Z")).toEqual([]);
  });

  it("links a new account with no ledger match", () => {
    const s = store();
    s.run(linkAccount, { ...input, monarch_account: null });
    expect(s.get("plaid_account_links", { plaid_account_id: "plaid:acct" })).toMatchObject({
      monarch_account_id: null,
    });
  });

  it("refuses an unknown account", () => {
    expect(() => store().plan(linkAccount, { ...input, monarch_account: "monarch:x" })).toThrow(
      "not found",
    );
    expect(() => memoryStore().plan(linkAccount, input)).toThrow("not found");
  });
});
