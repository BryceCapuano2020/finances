import {
  categoryMonthly,
  categoryPace,
  categoryTopMerchants,
  historyStart,
  merchantAverageCents,
  merchantMonthly,
  merchantRows,
  merchantSpentCents,
  merchantTopCategoryId,
  merchantVersusUsual,
  merchantWeekday,
  merchantWeekdayAverageCents,
  type Snapshot,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { type Grant, writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { getSpending } from "./tools/read/spending.ts";

const TODAY = "2030-02-01";
const NOW = new Date(`${TODAY}T12:00:00Z`);
const MONTH = "2030-01";

const setup = async () => {
  const f = await writeFixture();
  await f.ledger.upsertTransactions(
    ["2029-09-03", "2029-10-08", "2029-11-05", "2029-12-10", "2030-01-07"].map((date, i) =>
      makeTransaction({
        id: `p${i}`,
        date,
        merchant: "Corner Shop",
        categoryId: "c1",
        amountCents: -100 * (i + 1) - 1,
      }),
    ),
  );
  const get = async (path: string) => {
    const env = { DB: f.db, APP_TIME_ZONE: "UTC" } as unknown as Env;
    const app = buildApp(env, () => ({ verify: async () => true }));
    const res = await app.request(path, { headers: { "cf-access-jwt-assertion": "t" } }, env);
    expect(res.status, path).toBe(200);
    return res.json() as Promise<any>;
  };
  const screen = async (): Promise<Snapshot> => ({
    ...(await get(`/api/snapshot?from=${historyStart(TODAY)}&to=${TODAY}`)),
    transactions: await get(`/api/transactions?from=2000-01-01&to=${TODAY}&limit=500`),
  });
  const tool = async (args: object, grant: Grant = {}) => {
    const { ctx } = testContext({ db: f.db, now: NOW, ...grant });
    return (await call(getSpending, args, ctx)).data as any;
  };
  return { screen, tool };
};

describe("the category page", () => {
  it("gives the figures the screen computes", async () => {
    const { screen, tool } = await setup();
    const snapshot = await screen();
    const pace = categoryPace(snapshot, "c1", MONTH, TODAY);
    const page = (await tool({ month: MONTH, category: "c1" })).category_page;
    expect(pace.avgMonthCents).toBeGreaterThan(0);
    expect(page).toMatchObject({
      spent_cents: pace.spentCents,
      planned_cents: pace.plannedCents,
      avg_month_cents: pace.avgMonthCents,
      avg_to_date_cents: pace.avgToDateCents,
      against: pace.against,
      gap_cents: pace.gapCents,
    });
    expect(page.months).toEqual(
      categoryMonthly(snapshot, "c1", "2030-02").map((m) => ({
        month: m.month,
        spent_cents: m.cents,
        planned_cents: m.plannedCents,
      })),
    );
    const top = categoryTopMerchants(snapshot, "c1", MONTH);
    expect(page.top_merchants_year).toEqual(
      top.year.map((m) => ({ merchant: m.id, name: m.name, spent_cents: m.cents })),
    );
    expect(page.top_merchants_month).toHaveLength(top.month.length);
  });
});

describe("the merchant page", () => {
  it("gives the figures the screen computes, with no month to name", async () => {
    const { screen, tool } = await setup();
    const snapshot = await screen();
    const rows = merchantRows(snapshot);
    const usual = merchantVersusUsual(snapshot, "Corner Shop", TODAY);
    const page = (await tool({ merchant: "Corner Shop" })).merchant_page;
    expect(page).toEqual({
      merchant: "Corner Shop",
      category_id: merchantTopCategoryId(rows, "Corner Shop"),
      spent_cents: merchantSpentCents(rows, "Corner Shop", TODAY),
      average_cents: merchantAverageCents(rows, "Corner Shop", TODAY),
      weekday_average_cents: merchantWeekdayAverageCents(rows, "Corner Shop", TODAY),
      usual_to_date_cents: usual.complete ? usual.usualToDateCents : null,
      gap_cents: usual.complete ? usual.gapCents : null,
      months: merchantMonthly(rows, "Corner Shop", TODAY).map((m) => ({
        month: m.month,
        spent_cents: m.cents,
      })),
      weekdays_from_monday_cents: merchantWeekday(rows, "Corner Shop", TODAY).map((d) => d.cents),
    });
  });

  it("says when no merchant has that name", async () => {
    const { tool } = await setup();
    expect(JSON.stringify(await tool({ merchant: "Nobody" }))).toContain("No merchant");
  });
});
