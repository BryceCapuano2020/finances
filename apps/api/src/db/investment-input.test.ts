import { describe, expect, it } from "vitest";
import { makeAccount } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { investmentInput } from "./investment-input.ts";
import { d1Ledger } from "./ledger.ts";

describe("investment input", () => {
  it("names the account that took an import's history and the day it ended", async () => {
    const db = testD1();
    const ledger = d1Ledger(db, () => "2030-11-01T12:00:00Z");
    await ledger.upsertAccounts([
      makeAccount({ id: "monarch:a", source: "monarch", externalId: "a", type: "investment" }),
      makeAccount({ id: "plaid:a", source: "plaid", externalId: "a", type: "investment" }),
    ]);
    await db.batch([
      db.prepare("UPDATE accounts SET closed_on = '2030-11-01' WHERE id = 'monarch:a'"),
      db.prepare(
        "INSERT INTO plaid_account_links (plaid_account_id, item_id, monarch_account_id, confirmed_at) VALUES ('plaid:a', 'item', 'monarch:a', '2030-11-01T12:00:00Z')",
      ),
    ]);
    const input = await investmentInput(ledger, "2030-10-01", "2030-11-01");
    expect([...(input.takeovers ?? [])]).toEqual([["2030-11-01", [["plaid:a"]]]]);
  });
});
