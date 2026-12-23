import { cashFlowViews, historyStart, periodOf, type Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { getCashFlow } from "./tools/read/cashflow.ts";

const TODAY = "2030-02-01";
const NOW = new Date(`${TODAY}T12:00:00Z`);
const MONTHS = { from_month: "2030-01", to_month: "2030-01" };

const setup = async () => {
  const f = await writeFixture();
  await f.ledger.upsertTransactions(
    ["2029-11-07", "2029-12-05", "2030-01-09"].map((date, i) =>
      makeTransaction({ id: `w${i}`, date, categoryId: "c1", amountCents: -100 * (i + 1) - 7 }),
    ),
  );
  const env = { DB: f.db } as unknown as Env;
  const res = await buildApp(env, () => ({ verify: async () => true })).request(
    `/api/snapshot?from=${historyStart(TODAY)}&to=${TODAY}`,
    { headers: { "cf-access-jwt-assertion": "t" } },
    env,
  );
  const snapshot = (await res.json()) as Snapshot;
  const full: Snapshot = await f.ledger.snapshot("0000-01-01", TODAY);
  const tool = async (args: object) => {
    const { ctx } = testContext({ db: f.db, now: NOW });
    return (await call(getCashFlow, args, ctx)).data as any;
  };
  return { snapshot, full, tool };
};

describe("cash flow for one period", () => {
  it.each(["day", "week", "month", "year"] as const)(
    "gives the %s the screen draws",
    async (kind) => {
      const { snapshot, tool } = await setup();
      const { start, end } = periodOf(kind, "2030-01-09");
      const views = cashFlowViews(snapshot, start, end, TODAY, { whole: false });
      const { period } = await tool({ ...MONTHS, period: kind, date: "2030-01-09" });
      expect(period).toMatchObject({
        from: start,
        to: end,
        saved_label: views.soFar.saved.label,
        saved_shown_cents: views.soFar.saved.amountCents,
        expected_income_cents: views.soFar.expectedIncomeCents,
        income_cents: views.soFar.headline.incomeCents,
        spending_cents: views.soFar.headline.spentCents,
        projected: { income_cents: views.projected.headline.incomeCents },
      });
      expect(period.rows).toHaveLength(views.soFar.nodes.length);
      for (const [i, node] of views.soFar.nodes.entries())
        expect(period.rows[i]).toMatchObject({
          label: node.label,
          cents: node.valueCents,
          avg_cents: node.avgCents,
        });
    },
  );

  it("draws a period that starts before the history the app loads", async () => {
    const { full, tool } = await setup();
    for (const [date, from, to] of [
      ["2029-06-01", "2029-01-01", "2029-12-31"],
      ["2027-06-01", "2027-01-01", "2027-12-31"],
    ] as const) {
      const views = cashFlowViews(full, from, to, TODAY, { whole: false });
      const { period } = await tool({ ...MONTHS, period: "year", date });
      expect(period.spending_cents).toBe(views.soFar.headline.spentCents);
    }
  });

  it("asks for a period and a date together", async () => {
    const { tool } = await setup();
    expect(JSON.stringify(await tool({ ...MONTHS, period: "week" }))).toContain("period and date");
  });

  it("is left out when only months are asked for", async () => {
    const { tool } = await setup();
    expect((await tool(MONTHS)).period).toBeUndefined();
  });
});
