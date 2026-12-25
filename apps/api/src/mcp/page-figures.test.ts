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
  type Transaction,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeAccount, makeTransaction } from "../../test/builders.ts";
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
  const screen = async (): Promise<Snapshot> => {
    const loaded: Snapshot = await get(`/api/snapshot?from=${historyStart(TODAY)}&to=${TODAY}`);
    return { ...loaded, accounts: loaded.accounts.filter((a) => !a.hidden) };
  };
  const tool = async (args: object, grant: Grant = {}) => {
    const { ctx } = testContext({ db: f.db, now: NOW, ...grant });
    return (await call(getSpending, args, ctx)).data as any;
  };
  return { f, screen, tool };
};

const charge = (id: string, date: string, extra: Partial<Transaction> = {}) =>
  makeTransaction({ id, date, merchant: "Zed", categoryId: "c2", amountCents: -1000, ...extra });

const agree = async (made: Awaited<ReturnType<typeof setup>>, month: string) => {
  const snapshot = await made.screen();
  const every = await made.f.ledger.snapshot("0000-01-01", TODAY);
  const whole = { ...every, accounts: every.accounts.filter((a) => !a.hidden) };
  const rows = merchantRows(snapshot);
  const pace = categoryPace(whole, "c2", month, TODAY);
  const usual = merchantVersusUsual(snapshot, "Zed", TODAY);
  const out = await made.tool({ month, category: "c2", merchant: "Zed" });
  expect(out.category_page).toMatchObject({
    spent_cents: pace.spentCents,
    avg_month_cents: pace.avgMonthCents,
    gap_cents: pace.against === null ? null : pace.gapCents,
  });
  expect(out.category_page.top_merchants_year.map((m: { merchant: string }) => m.merchant)).toEqual(
    categoryTopMerchants(whole, "c2", month).year.map((m) => m.id),
  );
  expect(out.merchant_page).toMatchObject({
    category_id: merchantTopCategoryId(rows, "Zed"),
    spent_cents: merchantSpentCents(snapshot, "Zed", TODAY),
    usual_to_date_cents: usual.complete ? usual.usualToDateCents : null,
    gap_cents: usual.complete ? usual.gapCents : null,
  });
};

describe("a page over data the screen does not load", () => {
  it("averages a category from the whole history, and a merchant as the screen does", async () => {
    const made = await setup();
    await made.f.ledger.upsertTransactions([
      ...["2027-05-03", "2029-11-05", "2029-12-05", "2030-01-05", "2030-02-01"].map((d) =>
        charge(`z${d}`, d),
      ),
      ...["2027-01-02", "2027-01-03", "2027-01-04", "2027-01-06", "2027-01-07", "2027-01-08"].map(
        (d) => charge(`o${d}`, d, { categoryId: "c1" }),
      ),
      ...["2028-10-05", "2028-11-05", "2028-12-05", "2029-01-05"].map((d) =>
        charge(`q${d}`, d, { merchant: "Old Co", amountCents: -9000 }),
      ),
    ]);
    await agree(made, "2030-01");
    await agree(made, "2029-04");
  });

  it("judges never posted rows without hidden accounts, as the screen does", async () => {
    const made = await setup();
    await made.f.ledger.upsertAccounts([
      makeAccount({ id: "a5", externalId: "x5", source: "plaid" }),
    ]);
    await made.f.db.prepare("UPDATE accounts SET hidden = 1 WHERE id = 'a5'").run();
    await made.f.ledger.upsertTransactions([
      charge("plaid:b1", "2030-01-02", { accountId: "a5", merchant: "Bank" }),
      charge("plaid:b2", "2030-01-25", { accountId: "a5", merchant: "Bank" }),
      charge("monarch:p1", "2030-01-10", { accountId: "a5", amountCents: -7777, pending: true }),
      charge("z1", "2030-01-03", { amountCents: -100 }),
    ]);
    await agree(made, "2030-01");
  });

  it("has no category page for a month the screen cannot show", async () => {
    const { tool } = await setup();
    expect(JSON.stringify(await tool({ month: "2030-03", category: "c2" }))).toContain("to come");
    for (const month of ["2029-02", "2029-03"])
      expect((await tool({ month, category: "c2" })).category_page).toBeDefined();
  });
});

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

describe("a category page for a month older than the loaded year", () => {
  it("draws the bars and figures the panel draws", async () => {
    const made = await setup();
    await made.f.ledger.upsertTransactions([
      charge("old1", "2027-03-05"),
      charge("old2", "2027-04-05"),
    ]);
    const every = await made.f.ledger.snapshot("0000-01-01", TODAY);
    const page = (await made.tool({ month: "2027-04", category: "c2" })).category_page;
    expect(page.spent_cents).toBe(categoryPace(every, "c2", "2027-04", TODAY).spentCents);
    expect(page.months).toEqual(
      categoryMonthly(every, "c2", "2027-04", "2027-04").map((m) => ({
        month: m.month,
        spent_cents: m.cents,
        planned_cents: m.plannedCents,
      })),
    );
  });

  it("gives no average where none is known", async () => {
    const { tool } = await setup();
    const page = (await tool({ month: "2029-01", category: "c2" })).category_page;
    expect(page).toMatchObject({ avg_month_cents: null, avg_to_date_cents: null });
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
      spent_cents: merchantSpentCents(snapshot, "Corner Shop", TODAY),
      average_cents: merchantAverageCents(snapshot, "Corner Shop", TODAY),
      weekday_average_cents: merchantWeekdayAverageCents(snapshot, "Corner Shop", TODAY),
      usual_to_date_cents: usual.complete ? usual.usualToDateCents : null,
      gap_cents: usual.complete ? usual.gapCents : null,
      months: merchantMonthly(snapshot, "Corner Shop", TODAY).map((m) => ({
        month: m.month,
        spent_cents: m.cents,
      })),
      weekdays_from_monday_cents: merchantWeekday(snapshot, "Corner Shop", TODAY).map(
        (d) => d.cents,
      ),
    });
  });

  it("says when no merchant has that name", async () => {
    const { tool } = await setup();
    expect(JSON.stringify(await tool({ merchant: "Nobody" }))).toContain("No merchant");
  });
});
