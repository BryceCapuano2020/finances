import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

describe("snapshot spending from before the range", () => {
  it("arrives as monthly totals, by the date the owner set", async () => {
    const ledger = d1Ledger(testD1(), () => "2030-06-30T12:00:00Z");
    await ledger.upsertAccounts([makeAccount()]);
    await ledger.upsertCategories([makeCategory()]);
    await ledger.upsertTransactions([
      makeTransaction({ id: "old", date: "2029-01-05" }),
      makeTransaction({ id: "moved", date: "2030-06-02" }),
      makeTransaction({ id: "new", date: "2030-06-03" }),
    ]);
    await ledger.setOverride("moved", { date: "2029-01-20" });

    const snapshot = await ledger.snapshot("2030-06-01", "2030-06-30");

    const { accountId, categoryId, amountCents } = makeTransaction({ id: "old" });
    expect(snapshot.transactions.map((t) => t.id)).toEqual(["new"]);
    expect(snapshot.older).toEqual({
      before: "2030-06-01",
      firstDate: "2029-01-05",
      starts: [{ accountId, categoryId, date: "2029-01-05" }],
      totals: [{ month: "2029-01", accountId, categoryId, cents: -2 * amountCents }],
    });
  });
});
