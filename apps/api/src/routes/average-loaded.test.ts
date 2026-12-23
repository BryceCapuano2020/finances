import { categoryPace, historyStart, planView, type Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { getPlan } from "../mcp/tools/read/plan.ts";
import { getSpending } from "../mcp/tools/read/spending.ts";

const TODAY = "2030-02-01";
const MONTH = "2029-03";
const EXACT = { whole: false };

const setup = async () => {
  const f = await writeFixture();
  const months = ["08", "09", "10", "11", "12"].map((m) => `2028-${m}`);
  await f.ledger.upsertTransactions(
    [...months, "2029-01", "2029-02", "2029-03"].map((m, i) =>
      makeTransaction({ id: m, date: `${m}-10`, categoryId: "c1", amountCents: -1_000 - 100 * i }),
    ),
  );
  const env = { DB: f.db } as unknown as Env;
  const res = await buildApp(env, () => ({ verify: async () => true })).request(
    `/api/snapshot?from=${historyStart(TODAY)}&to=${TODAY}`,
    { headers: { "cf-access-jwt-assertion": "t" } },
    env,
  );
  const ctx = () => testContext({ db: f.db, now: new Date(`${TODAY}T12:00:00Z`) }).ctx;
  return { loaded: (await res.json()) as Snapshot, ctx };
};

describe("averages for a month near the edge of the loaded year", () => {
  it("are the same on the Budget screen and for the assistant", async () => {
    const { loaded, ctx } = await setup();
    const plan = planView(loaded, MONTH, { ...EXACT, today: TODAY, averages: true });
    const { data } = await call(getPlan, { month: MONTH, response_format: "detailed" }, ctx());
    const [average] = (data as { averages: { avg_month_cents: number }[] }).averages;
    expect(average?.avg_month_cents).toBeGreaterThan(0);
    expect(plan.flexibleTile?.avgMonthCents).toBe(average?.avg_month_cents);
  });

  it("are the same on the category page and for the assistant", async () => {
    const { loaded, ctx } = await setup();
    const page = categoryPace(loaded, "c1", MONTH, TODAY);
    const { data } = await call(getSpending, { month: MONTH, category: "c1" }, ctx());
    expect(page.avgMonthCents).toBeGreaterThan(0);
    expect(data).toMatchObject({ category_page: { avg_month_cents: page.avgMonthCents } });
  });
});
