import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { screenWorld, TODAY } from "../../test/mcp/screen.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import type { ToolDef } from "./contract.ts";
import { getCashFlow } from "./tools/read/cashflow.ts";
import { getOverview } from "./tools/read/overview.ts";
import { getPlan } from "./tools/read/plan.ts";
import { getSpending } from "./tools/read/spending.ts";
import { searchTransactions } from "./tools/read/transactions.ts";

const row = (id: string, date: string, amountCents: number, accountId: string) =>
  makeTransaction({ id, date, amountCents, accountId, categoryId: "c2", merchant: id });

const CHARGE_MONTHS = ["2029-01", "2029-03"];

const answers = async (otherAccount: boolean) => {
  const charges = CHARGE_MONTHS.map((m) => row(`charge-${m}`, `${m}-13`, -9_000, "a2"));
  const backs = CHARGE_MONTHS.map((m) => row(`back-${m}`, `${m}-20`, 4_000, "a3"));
  const w = await screenWorld(otherAccount ? [...charges, ...backs] : charges);
  if (otherAccount)
    for (const m of CHARGE_MONTHS) await w.ledger.createPaybackLink(`charge-${m}`, `back-${m}`);
  const ask = async (tool: unknown, args: object) => {
    const { ctx } = testContext({
      db: w.db,
      now: new Date(`${TODAY}T12:00:00Z`),
      accountIds: ["a2"],
    });
    return (await call(tool as ToolDef, args, ctx)).data;
  };
  return {
    overview: await ask(getOverview, {}),
    plan: await ask(getPlan, { month: "2029-03", response_format: "detailed" }),
    year: await ask(getSpending, { year: 2029, month: "2029-03" }),
    category: await ask(getSpending, { month: "2029-03", category: "c2" }),
    merchant: await ask(getSpending, { merchant: "charge-2029-03" }),
    pace: await ask(getSpending, { pace: "year", date: "2029-06-01" }),
    cash: await ask(getCashFlow, { from_month: "2029-01", to_month: "2029-03" }),
    rows: await ask(searchTransactions, { from: "2029-01-01", to: "2029-12-31" }),
  };
};

describe("a connection limited to one account", () => {
  it("answers the same whatever another account paid back", async () => {
    expect(await answers(true)).toEqual(await answers(false));
  });
});
