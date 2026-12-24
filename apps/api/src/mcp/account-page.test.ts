import { accountRowIds, wealthTimeline } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeAccount, makeTransaction } from "../../test/builders.ts";
import { assistant } from "../../test/mcp/bank.ts";
import { screenWorld, TODAY } from "../../test/mcp/screen.ts";
import { listAccounts } from "./tools/read/accounts.ts";
import { getNetWorth } from "./tools/read/networth.ts";
import { searchTransactions } from "./tools/read/transactions.ts";

const IMPORTED = "monarch:history-assets";

const withImportedTotal = async () => {
  const w = await screenWorld();
  await w.ledger.upsertAccounts([
    makeAccount({ id: IMPORTED, externalId: "history", type: "other", balanceCents: 0 }),
  ]);
  await w.db
    .prepare("UPDATE accounts SET closed_on = '2029-10-15' WHERE id = ?")
    .bind(IMPORTED)
    .run();
  await w.ledger.recordBalances([
    { accountId: IMPORTED, date: "2029-08-31", balanceCents: 500_000 },
    { accountId: IMPORTED, date: "2029-09-30", balanceCents: 510_000 },
    { accountId: "a1", date: "2029-11-30", balanceCents: 100_000 },
    { accountId: "a1", date: "2029-12-31", balanceCents: 110_000 },
  ]);
  return w;
};

describe("get_net_worth before per-account history", () => {
  it.each(["month", "day"])("splits only the %s points the screen splits", async (interval) => {
    const w = await withImportedTotal();
    const points = await w.get<never[]>(
      `/api/net-worth?from=1970-01-01&to=${TODAY}&backfill=saved&accounts=1`,
    );
    const { days } = wealthTimeline(points, (await w.screen()).accounts, TODAY, "ALL");
    const split = new Set(days.filter((d) => d.split).map((d) => d.date));
    const out = await w.read(getNetWorth, { from: "2029-08-01", to: TODAY, interval, limit: 200 });
    const shown = out.series.map((p: { date: string }) => p.date);
    expect(shown.some((date: string) => !split.has(date))).toBe(true);
    expect(out.series_bands.map((b: { date: string }) => b.date)).toEqual(
      shown.filter((date: string) => split.has(date)),
    );
  });
});

const replaced = async () => {
  const w = await screenWorld();
  const same = { institution: "First Sample Bank", type: "cash" as const, mask: "4321" };
  await w.ledger.upsertAccounts([
    makeAccount({ id: "monarch:old", externalId: "old", name: "Everyday Checking", ...same }),
    makeAccount({
      id: "plaid:new",
      externalId: "new",
      source: "plaid",
      name: "Total Checking",
      ...same,
    }),
  ]);
  await w.db.prepare("UPDATE accounts SET closed_on = '2029-06-30' WHERE id = 'monarch:old'").run();
  await w.ledger.upsertTransactions([
    makeTransaction({ id: "monarch:r1", accountId: "monarch:old", date: "2029-05-02" }),
    makeTransaction({ id: "plaid:r2", accountId: "plaid:new", date: "2030-02-02" }),
  ]);
  return w;
};

describe("an account that replaced an imported one", () => {
  it("names the ids whose rows its page lists", async () => {
    const w = await replaced();
    const app = await w.get<Parameters<typeof accountRowIds>[0]>(
      `/api/snapshot?from=2029-01-01&to=${TODAY}`,
    );
    const { rows } = await w.read(listAccounts, {});
    const row = rows.find((r: { id: string }) => r.id === "plaid:new");
    expect(row.history_account_ids).toEqual(accountRowIds(app, "plaid:new"));
    const found = await w.read(searchTransactions, { account: row.history_account_ids });
    expect(found.rows.map((r: { id: string }) => r.id)).toEqual(["plaid:r2", "monarch:r1"]);
    expect(rows.find((r: { id: string }) => r.id === "a1")).not.toHaveProperty(
      "history_account_ids",
    );
  });

  it("follows a confirmed bank link between two names", async () => {
    const w = await screenWorld();
    await w.ledger.upsertAccounts([
      makeAccount({ id: "monarch:old", externalId: "old", name: "Old Card", mask: "1111" }),
      makeAccount({ id: "plaid:new", externalId: "new", source: "plaid", name: "New Card" }),
    ]);
    await w.db
      .prepare("UPDATE accounts SET closed_on = '2029-06-30' WHERE id = 'monarch:old'")
      .run();
    await w.db
      .prepare(
        `INSERT INTO plaid_account_links (plaid_account_id, item_id, monarch_account_id, confirmed_at)
         VALUES (?, 'item-1', ?, '2029-06-30')`,
      )
      .bind("plaid:new", "monarch:old")
      .run();
    const { rows } = await w.read(listAccounts, {});
    expect(rows.find((r: { id: string }) => r.id === "plaid:new").history_account_ids).toEqual([
      "monarch:old",
      "plaid:new",
    ]);
  });

  it("does not name an account a limited connection cannot see", async () => {
    const w = await replaced();
    const call = assistant(
      w.db,
      { DB: w.db } as never,
      {} as never,
      new Date(`${TODAY}T12:00:00Z`),
    );
    const out = await call("list_accounts", {}, ["plaid:new"]);
    expect(JSON.stringify(out.value)).not.toContain("monarch:old");
  });
});
