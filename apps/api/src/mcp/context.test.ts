import { expect, it } from "vitest";
import { makeAccount, makeTransaction } from "../../test/builders.ts";
import { testContext } from "../../test/mcp.ts";

const seeded = async (accountIds: "all" | string[]) => {
  const { ctx, context } = testContext({ accountIds, sessionId: "s-9" });
  await ctx.ledger.upsertAccounts([
    makeAccount({ id: "a1", externalId: "e1" }),
    makeAccount({ id: "a2", externalId: "e2" }),
  ]);
  await ctx.ledger.upsertTransactions([
    makeTransaction({ id: "t1", accountId: "a1", categoryId: null }),
    makeTransaction({ id: "t2", accountId: "a2", categoryId: null }),
  ]);
  return Object.assign(ctx, { context });
};

it("sees every account, future ones included, on an all grant", async () => {
  const ctx = await seeded("all");
  expect((await ctx.ledger.accounts()).map((a) => a.id).sort()).toEqual(["a1", "a2"]);
  expect(ctx.allows("a-later")).toBe(true);
});

it("limits accounts and transactions to a listed grant", async () => {
  const ctx = await seeded(["a1"]);
  expect((await ctx.ledger.accounts()).map((a) => a.id)).toEqual(["a1"]);
  const all = await ctx.ledger.transactions({ limit: 100 });
  expect(all.map((t) => t.id)).toEqual(["t1"]);
  expect(await ctx.ledger.transactionById("t2")).toBeNull();
  expect(ctx.allows("a2")).toBe(false);
});

it("writes as the agent, with the connection, tool, summary and session", async () => {
  const { context } = await seeded("all");
  const ctx = context("Set notes on 1 transaction");
  await ctx.ledger.setOverride("t1", { notes: "agent note" });
  const [batch] = (await ctx.ledger.changes(null, 10)).batches;
  expect(batch).toMatchObject({
    actor: { kind: "agent", connectionId: "conn-1", clientId: "client-1", name: "Test agent" },
    connectionId: "conn-1",
    sessionId: "s-9",
    tool: "test_tool",
    summary: "Set notes on 1 transaction",
  });
});

it("pages a scoped search over rows of other accounts without losing rows", async () => {
  const { ctx } = testContext({ accountIds: ["a2"] });
  await ctx.ledger.upsertAccounts([
    makeAccount({ id: "a1", externalId: "e1" }),
    makeAccount({ id: "a2", externalId: "e2" }),
  ]);
  const outside = Array.from({ length: 6 }, (_, i) =>
    makeTransaction({ id: `o${i}`, accountId: "a1", categoryId: null, date: `2026-02-0${i + 1}` }),
  );
  const inside = Array.from({ length: 5 }, (_, i) =>
    makeTransaction({ id: `i${i}`, accountId: "a2", categoryId: null, date: `2026-01-0${i + 1}` }),
  );
  await ctx.ledger.upsertTransactions([...outside, ...inside]);
  const seen: string[] = [];
  for (let offset = 0; offset < 6; offset += 2) {
    const page = await ctx.ledger.transactions({ limit: 2, offset });
    expect(page.length).toBe(offset === 4 ? 1 : 2);
    seen.push(...page.map((t) => t.id));
  }
  expect(seen.sort()).toEqual(inside.map((t) => t.id).sort());
});

it("keeps a scoped search inside the grant when it names other accounts", async () => {
  const ctx = await seeded(["a1"]);
  expect(await ctx.ledger.transactions({ limit: 10, accountIds: ["a2"] })).toEqual([]);
  expect(await ctx.ledger.transactions({ limit: 10, accountId: "a2" })).toEqual([]);
});
