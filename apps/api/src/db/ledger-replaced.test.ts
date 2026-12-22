import { describe, expect, it } from "vitest";
import { makeAccount } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

describe("accounts", () => {
  it("name the linked account that replaces an imported one", async () => {
    const db = testD1();
    const ledger = d1Ledger(db);
    await ledger.upsertAccounts([
      makeAccount({ id: "linked", externalId: "e1", source: "plaid" }),
      makeAccount({ id: "imported", externalId: "e2", source: "monarch" }),
    ]);
    await db
      .prepare(
        "INSERT INTO plaid_account_links (plaid_account_id, item_id, monarch_account_id, confirmed_at) VALUES ('linked', 'i1', 'imported', 't')",
      )
      .run();
    await db.prepare("UPDATE accounts SET closed_on = '2030-06-01' WHERE id = 'imported'").run();
    const { accounts } = await ledger.snapshot("2030-01-01", "2030-12-31");
    expect(accounts.map((a) => [a.id, a.replacedById])).toEqual([
      ["imported", "linked"],
      ["linked", undefined],
    ]);
  });
});
