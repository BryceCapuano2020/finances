import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import { getOverview } from "./tools/read/overview.ts";
import { getPlan } from "./tools/read/plan.ts";
import { getSpending } from "./tools/read/spending.ts";

const setup = async (now = "2030-02-01") => {
  const f = await writeFixture();
  const { ctx } = testContext({ db: f.db, now: new Date(`${now}T12:00:00Z`) });
  return { f, ctx };
};

describe("an average that cannot be told is null, never 0", () => {
  it("on a category page", async () => {
    const { ctx } = await setup();
    const { data } = await call(getSpending, { month: "2029-01", category: "c1" }, ctx);
    expect((data as any).category_page).toMatchObject({
      avg_month_cents: null,
      avg_to_date_cents: null,
      gap_cents: null,
    });
  });

  it("on a year and on a month's usual total", async () => {
    const { ctx } = await setup();
    const { data } = await call(getSpending, { month: "2029-01", year: 2029 }, ctx);
    expect((data as any).year_view.avg_month_cents).toBeNull();
    expect((data as any).usual_total_cents).toBeNull();
  });

  it("on a merchant first charged this month", async () => {
    const { f, ctx } = await setup();
    await f.ledger.upsertTransactions([
      makeTransaction({ id: "n1", date: "2030-02-01", merchant: "New Place" }),
    ]);
    const { data } = await call(getSpending, { merchant: "New Place" }, ctx);
    expect((data as any).merchant_page.average_cents).toBeNull();
  });

  it("on the overview before a month is complete", async () => {
    const { ctx } = await setup("2030-01-20");
    const { data } = await call(getOverview, {}, ctx);
    expect(data).toMatchObject({ usual_cents: null, drift_cents: null });
  });

  it("on the budget for a month to come", async () => {
    const { ctx } = await setup();
    const asked = { month: "2030-03", response_format: "detailed" };
    const { data } = await call(getPlan, asked, ctx);
    const averages = (data as any).averages as { avg_to_date_cents: number | null }[];
    expect(averages.length).toBeGreaterThan(0);
    expect(averages.map((a) => a.avg_to_date_cents)).toEqual(averages.map(() => null));
  });

  it("but keeps a usual total its own rows carry", async () => {
    const { f, ctx } = await setup();
    await f.ledger.upsertTransactions(
      ["2029-03", "2029-04", "2029-05"].map((m) =>
        makeTransaction({ id: m, date: `${m}-10`, categoryId: "c1", amountCents: -3000 }),
      ),
    );
    const range = { from: "2029-03-01", to: "2029-06-30" };
    const { data } = await call(getSpending, range, ctx);
    expect((data as any).rows.some((r: any) => r.usual_cents !== null)).toBe(true);
    expect((data as any).usual_total_cents).not.toBeNull();
  });
});
