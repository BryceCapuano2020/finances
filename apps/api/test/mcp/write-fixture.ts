import { d1Ledger } from "../../src/db/ledger.ts";
import type { ConnectionInfo, Outcome, Scope, WriteResult } from "../../src/mcp/contract.ts";
import { limitStore } from "../../src/mcp/limits.ts";
import { TOOLS } from "../../src/mcp/registry.ts";
import { runTool } from "../../src/mcp/run.ts";
import {
  makeAccount,
  makeCategory,
  makeInsight,
  makeRule,
  makeStream,
  makeTransaction,
} from "../builders.ts";
import { dump } from "../changes/fixture.ts";
import { testD1 } from "../d1.ts";
import { testContext } from "../mcp.ts";

export interface Grant {
  scopes?: Scope[];
  accountIds?: ConnectionInfo["accountIds"];
  connectionId?: string;
  sessionId?: string;
  dailyRowCap?: number;
}

export const READ_ONLY: Grant = { scopes: ["ledger:read"] };
export const SOME: Grant = { accountIds: ["a1", "a3"] };

const NOW = new Date("2030-02-01T12:00:00Z");

export const writeFixture = async () => {
  const db = testD1();
  let n = 0;
  const ledger = d1Ledger(
    db,
    () => NOW.toISOString(),
    () => `id${n++}`,
  );
  await ledger.upsertAccounts([
    makeAccount(),
    makeAccount({ id: "a2", source: "plaid", externalId: "x2", name: "Card" }),
    makeAccount({ id: "a3", source: "manual", externalId: "x3", name: "Cash Box" }),
    makeAccount({ id: "a4", source: "manual", externalId: "x4", name: "Old Savings" }),
  ]);
  await ledger.upsertCategories([makeCategory(), makeCategory({ id: "c2", name: "Household" })]);
  await ledger.upsertTransactions([
    makeTransaction({ id: "t1", date: "2030-01-10", categoryId: null }),
    makeTransaction({ id: "t2", date: "2030-01-11", categoryId: null }),
    makeTransaction({ id: "t3", date: "2030-01-12", merchant: "Bus Line", accountId: "a2" }),
    makeTransaction({ id: "t4", date: "2030-01-14", merchant: "Friend", amountCents: 2_500 }),
    makeTransaction({
      id: "t5",
      date: "2030-01-15",
      merchant: "Friend",
      amountCents: 900,
      accountId: "a2",
    }),
    makeTransaction({
      id: "t6",
      date: "2030-01-05",
      accountId: "a3",
      merchant: "Cafe",
      rawDescription: "CAFE DOWNTOWN",
      amountCents: -2_000,
    }),
  ]);
  await ledger.replaceRules("manual", [makeRule({ id: "r0", actions: { setCategoryId: "c1" } })]);
  await ledger.saveInsights([makeInsight({ key: "i0" })]);
  await ledger.replaceRecurring("detected", [makeStream({ id: "gym|" })]);
  await ledger.setBudgetLine("2030-01", "c1", 10_000);
  const tag = await ledger.createTag("Trip");
  await ledger.setTransactionTags("t1", [tag.id]);
  await db.batch([db.prepare("DELETE FROM change_rows"), db.prepare("DELETE FROM change_batches")]);

  const call = (name: string, args: unknown, grant: Grant = {}) => {
    const tool = TOOLS.find((t) => t.name === name);
    if (!tool) throw new Error(`no tool ${name}`);
    const { ctx, context } = testContext({ db, now: NOW, tool: name, ...grant });
    const limits = limitStore(db, ctx.connection.id, NOW, "UTC", () => `h${n++}`);
    return runTool(tool, args as Record<string, unknown>, context, limits) as Promise<
      Outcome<WriteResult>
    >;
  };
  const batches = async () => (await ledger.changes(null, 200)).batches;
  return { db, ledger, tagId: tag.id, call, batches, dump: () => dump(db) };
};

export type WriteFixture = Awaited<ReturnType<typeof writeFixture>>;
