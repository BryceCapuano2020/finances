import type { Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeAccount, makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import { isWrite, type ReadToolDef } from "./contract.ts";
import { TOOLS } from "./registry.ts";
import { getOverview } from "./tools/read/overview.ts";

const NOW = new Date("2030-02-01T12:00:00Z");

const READS = TOOLS.filter((t) => !isWrite(t)) as ReadToolDef<unknown, unknown>[];

const ARGS: Record<string, object[]> = {
  get_spending: [{ month: "2030-01", category: "c1" }, { year: 2030 }],
  get_transactions: [{}, { account: "Away Card" }],
  get_cash_flow: [{}, { period: "month", date: "2030-01-15" }],
  get_plan: [{ month: "2030-01", response_format: "detailed" }],
  get_reference: [{ response_format: "detailed" }],
  get_net_worth: [{}, { range: "3M" }],
};

const row = (
  id: string,
  accountId: string,
  date: string,
  amountCents: number,
  extra: object = {},
) =>
  makeTransaction({
    id,
    accountId,
    date,
    amountCents,
    merchant: id,
    categoryId: "c1",
    ...extra,
  });

const unpostedRows = (accountId: string, key: string) => [
  row(`plaid:${key}-first`, accountId, "2030-01-02", -111),
  row(`plaid:${key}-last`, accountId, "2030-01-28", -222),
  row(`monarch:${key}-held`, accountId, "2030-01-10", -4_321, { pending: true }),
];

const setup = async () => {
  const f = await writeFixture();
  await f.ledger.upsertAccounts([
    makeAccount({ id: "a5", source: "plaid", externalId: "x5", name: "Away Card" }),
    makeAccount({ id: "a6", source: "plaid", externalId: "x6", name: "Shut Card" }),
  ]);
  await f.db.prepare("UPDATE accounts SET hidden = 1 WHERE id = 'a5'").run();
  await f.db.prepare("UPDATE accounts SET closed_on = '2030-01-31' WHERE id = 'a6'").run();
  await f.ledger.upsertTransactions([
    ...unpostedRows("a5", "away"),
    ...unpostedRows("a6", "shut"),
    row("away-out", "a5", "2030-01-20", -30_000, { categoryId: null, merchant: "Card Payment" }),
    row("card-in", "a2", "2030-01-20", 30_000, { categoryId: null, merchant: "Card Payment" }),
    row("away-friend", "a5", "2030-01-21", 4_321, { categoryId: null, merchant: "Venmo" }),
  ]);
  const answer = async (tool: ReadToolDef<unknown, unknown>, args: object, asTheApp: boolean) => {
    const { ctx } = testContext({ db: f.db, now: NOW });
    if (asTheApp) {
      const stored = ctx.ledger.snapshot.bind(ctx.ledger);
      ctx.ledger.snapshot = async (from, to): Promise<Snapshot> => {
        const loaded = await stored(from, to);
        return { ...loaded, accounts: loaded.accounts.filter((a) => !a.hidden) };
      };
    }
    return (await call(tool, args, ctx)).data;
  };
  return { answer };
};

describe("an older read with a hidden and a closed account", () => {
  it.each(READS.map((t) => [t.name, t] as const))("%s answers as the app does", async (name, t) => {
    const { answer } = await setup();
    for (const args of ARGS[name] ?? [{}])
      expect(await answer(t, args, false), JSON.stringify(args)).toEqual(
        await answer(t, args, true),
      );
  });
});

describe("a lapsed bank behind hidden accounts", () => {
  it("still asks a limited connection to reconnect it", async () => {
    const f = await writeFixture();
    await f.ledger.upsertAccounts([
      makeAccount({ id: "a5", source: "plaid", externalId: "x5", institution: "Lapsed Bank" }),
    ]);
    await f.db.prepare("UPDATE accounts SET hidden = 1 WHERE id = 'a5'").run();
    await f.ledger.recordSync({
      source: "plaid",
      startedAt: "2030-02-01T06:00:00Z",
      finishedAt: "2030-02-01T06:00:00Z",
      ok: true,
      counts: {},
    });
    const { ctx } = testContext({ db: f.db, now: NOW, accountIds: ["a5"] });
    const lapsed = {
      institution: "Lapsed Bank",
      error: "ITEM_LOGIN_REQUIRED",
      last_checked: "2030-01-05T00:00:00Z",
    };
    ctx.plaid = {
      connections: async () => ({ ok: true, value: [lapsed] }),
    } as unknown as NonNullable<typeof ctx.plaid>;
    const { data } = await call(getOverview, {}, ctx);
    expect(data.sync).toContainEqual(
      expect.objectContaining({ source: "plaid", needs_reconnect: ["Lapsed Bank"] }),
    );
  });
});
