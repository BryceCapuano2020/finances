import {
  cashFlowViews,
  categoriesWithHistory,
  categoryAverages,
  categoryMonthly,
  categoryPace,
  categoryTopMerchants,
  comparePeriod,
  historyStart,
  includedFlexible,
  longerStart,
  periodOf,
  planView,
  planViews,
  reviewQueueIn,
  type Snapshot,
  unpairedPaybacks,
  usualLacksRows,
  withoutBillMoney,
  yearView,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeCategory, makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import { getCashFlow } from "./tools/read/cashflow.ts";
import { getPaybacks } from "./tools/read/paybacks.ts";
import { getPlan } from "./tools/read/plan.ts";
import { getReviewQueue } from "./tools/read/review.ts";
import { getSchedule } from "./tools/read/schedule.ts";
import { getSpending } from "./tools/read/spending.ts";

const TODAY = "2030-12-15";
const NOW = new Date(`${TODAY}T12:00:00Z`);
const EXACT = { whole: false };

const monthsOf = (year: number) =>
  Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);

const setup = async () => {
  const f = await writeFixture();
  await f.ledger.upsertCategories([makeCategory({ id: "pay", name: "Pay", kind: "income" })]);
  await f.ledger.upsertTransactions(
    [2027, 2028, 2029, 2030].flatMap(monthsOf).flatMap((month, i) => [
      makeTransaction({
        id: `in${month}`,
        date: `${month}-01`,
        categoryId: "pay",
        amountCents: 100_000,
        merchant: "Harbor Works",
      }),
      makeTransaction({
        id: `out${month}`,
        date: `${month}-03`,
        categoryId: "c1",
        amountCents: -1_000 - 10 * i,
      }),
    ]),
  );
  const full: Snapshot = await f.ledger.snapshot("0000-01-01", TODAY);
  const tool = async (t: Parameters<typeof call>[0], args: object) => {
    const { ctx } = testContext({ db: f.db, now: NOW });
    const out = await call(t, args, ctx);
    return out.data as any;
  };
  return { ...f, full, tool };
};

const MONTHS = { from_month: "2029-01", to_month: "2029-12" };

describe("a question about the past is answered from the whole history", () => {
  it("gives a year that starts before the app's window in full", async () => {
    const { tool } = await setup();
    const out = await tool(getCashFlow, { ...MONTHS, period: "year", date: "2029-06-01" });
    const added = out.months.reduce((sum: number, m: any) => sum + m.income_cents, 0);
    expect(added).toBe(1_200_000);
    expect(out.period.income_cents).toBe(1_200_000);
  });

  it.each([
    ["month", "2029-03-10", "2029-03-01", "2029-03-31"],
    ["year", "2028-06-01", "2028-01-01", "2028-12-31"],
  ])("gives the %s of %s as the whole history has it", async (period, date, from, to) => {
    const { full, tool } = await setup();
    const views = cashFlowViews(full, from, to, TODAY, EXACT);
    const out = (await tool(getCashFlow, { ...MONTHS, period, date })).period;
    expect(out.spending_cents).toBe(views.soFar.headline.spentCents);
    expect(out.rows.map((r: any) => [r.label, r.cents, r.avg_cents, r.usual_cents])).toEqual(
      views.soFar.nodes.map((n) => [n.label, n.valueCents, n.avgCents, n.usualCents]),
    );
  });

  it("gives a past month's plan and averages", async () => {
    const { full, ledger, tool } = await setup();
    await ledger.setBudgetLine("2029-02", "c1", 5_000);
    const out = await tool(getPlan, { month: "2029-02", response_format: "detailed" });
    const plan = planView(full, "2029-02", { ...EXACT, showUnused: false });
    expect(out.top.spent_cents).toBe(plan.top.spentCents);
    expect(out.averages.map((a: any) => [a.category_id, a.avg_month_cents])).toEqual(
      categoryAverages(withoutBillMoney(full), "2029-02", TODAY)
        .filter((a) => a.avgMonthCents > 0)
        .map((a) => [a.categoryId, a.avgMonthCents]),
    );
  });

  it.each(["2030-02", "2030-12"])(
    "compares %s with its average as the Budget screen does",
    async (month) => {
      const { ledger, tool } = await setup();
      await ledger.setBudgetLine(month, "c1", 5_000);
      const start = historyStart(TODAY);
      const loaded = await ledger.snapshot(start, TODAY);
      const screen = { ...loaded, accounts: loaded.accounts.filter((a) => !a.hidden) };
      const tile = planViews(screen, month, {
        ...EXACT,
        showUnused: false,
        keep: categoriesWithHistory(screen, month, TODAY),
        averages: true,
        today: TODAY,
        historyFrom: start,
      }).shown.flexibleTile;
      const out = await tool(getPlan, { month });
      const average = month < "2030-12" ? tile?.avgMonthCents : tile?.avgToDateCents;
      expect(out.flexible_vs_avg_cents).toBe(average ? tile?.vsAvgCents : undefined);
    },
  );

  it("compares a month the app cannot open over the whole history", async () => {
    const { full, ledger, tool } = await setup();
    await ledger.setBudgetLine("2029-02", "c1", 5_000);
    const tile = planViews(full, "2029-02", {
      ...EXACT,
      showUnused: false,
      keep: categoriesWithHistory(full, "2029-02", TODAY),
      averages: true,
      today: TODAY,
    }).shown.flexibleTile;
    const out = await tool(getPlan, { month: "2029-02" });
    expect(out.flexible_vs_avg_cents).toBe(tile?.vsAvgCents);
  });

  it.each([2028, 2029])("gives the spending year section of %i", async (year) => {
    const { full, tool } = await setup();
    const view = yearView(full, year, TODAY, undefined, undefined, EXACT);
    const out = (await tool(getSpending, { year })).year_view;
    expect([out.total_cents, out.avg_month_cents]).toEqual([view.totalCents, view.avgCents]);
    expect(out.changes.map((c: any) => [c.name, c.change_cents])).toEqual(
      view.changes.map((c) => [c.name, c.deltaCents]),
    );
  });

  it.each([
    ["month", "2029-03-10", "previous"],
    ["year", "2029-06-01", "lastYear"],
  ] as const)("draws the pace of the %s of %s against %s", async (kind, date, compare) => {
    const { full, tool } = await setup();
    const period = periodOf(kind, date);
    const cmp = comparePeriod(includedFlexible(full), period, TODAY, compare);
    const out = (await tool(getSpending, { pace: kind, date, compare })).pace;
    expect(out.compare).toBe(compare);
    expect(out.current_cents).toEqual(cmp.current);
    expect(out.reference_cents).toEqual(cmp.reference);
  });

  it("draws the usual line of an early loaded month as the Overview does", async () => {
    const { ledger, tool } = await setup();
    const period = periodOf("month", "2030-02-01");
    const start = historyStart(TODAY);
    const loaded = await ledger.snapshot(start, TODAY);
    expect(usualLacksRows(loaded, period)).toBe(true);
    const longer = await ledger.snapshot(longerStart(TODAY), TODAY);
    const lineOf = (snapshot: Snapshot, since: string) =>
      comparePeriod(includedFlexible(snapshot), period, TODAY, "usual", since).reference;
    const screen = lineOf(longer, longerStart(TODAY));
    expect(screen).not.toEqual(lineOf(loaded, start));
    const args = { pace: "month", date: period.start, compare: "usual" };
    const out = (await tool(getSpending, args)).pace;
    expect(out.reference_cents).toEqual(screen);
  });

  it("compares a loaded month with a last year the window leaves out, as the Overview does", async () => {
    const { tool } = await setup();
    const out = await tool(getSpending, {
      pace: "month",
      date: "2030-11-01",
      compare: "lastYear",
    });
    expect(out.pace.compare).toBe("lastYear");
    expect(out.pace.reference_cents.at(-1)).toBeGreaterThan(0);
  });

  it("averages a category page at the edge of the year from the months before", async () => {
    const { full, tool } = await setup();
    const out = await tool(getSpending, { month: "2030-01", category: "c1" });
    const pace = categoryPace(full, "c1", "2030-01", TODAY);
    expect(out.category_page.avg_month_cents).toBe(pace.avgMonthCents);
  });

  it("gives the thirteenth month's category page as the screen draws it", async () => {
    const { ledger, tool } = await setup();
    const month = "2029-12";
    const app = await ledger.snapshot(historyStart(TODAY), TODAY);
    const longer = await ledger.snapshot(longerStart(TODAY), TODAY);
    const out = (await tool(getSpending, { month, category: "c1" })).category_page;
    const pace = categoryPace(app, "c1", month, TODAY);
    const bars = categoryMonthly(app, "c1", "2030-12", month);
    expect(bars).toHaveLength(13);
    expect(out).toMatchObject({
      spent_cents: pace.spentCents,
      avg_month_cents: pace.avgMonthCents,
      avg_to_date_cents: pace.avgToDateCents,
      gap_cents: pace.gapCents,
    });
    expect(out.months.map((m: any) => [m.month, m.spent_cents])).toEqual(
      bars.map((b) => [b.month, b.cents]),
    );
    expect(out.top_merchants_year.map((m: any) => m.spent_cents)).toEqual(
      categoryTopMerchants(longer, "c1", month).year.map((m) => m.cents),
    );
  });

  it("lists an old month's rows to review and refunds to pair", async () => {
    const { ledger, tool } = await setup();
    await ledger.upsertTransactions([
      makeTransaction({ id: "odd", date: "2028-05-09", categoryId: null }),
      makeTransaction({
        id: "back",
        date: "2028-05-20",
        categoryId: "c1",
        amountCents: 400,
        rawDescription: "Zelle payment from Ada Sample",
      }),
    ]);
    const full: Snapshot = await ledger.snapshot("0000-01-01", TODAY);
    const queue = await tool(getReviewQueue, { month: "2028-05" });
    expect(queue.rows.map((r: any) => r.transaction_id)).toEqual(
      reviewQueueIn(full, "2028-05").map((i) => i.transaction.id),
    );
    const paybacks = await tool(getPaybacks, { month: "2028-05" });
    expect(paybacks.total).toBe(unpairedPaybacks(full, "2028-05").length);
    expect(paybacks.total).toBeGreaterThan(0);
  });

  it("counts a payment made just before an asked range", async () => {
    const { ledger, send, tool } = await scheduleSetup();
    await ledger.upsertTransactions([
      makeTransaction({
        id: "p",
        date: "2028-02-03",
        amountCents: -9_000,
        merchant: "City Power",
        rawDescription: "CITY POWER",
      }),
    ]);
    await send();
    const out = await tool(getSchedule, { from: "2028-02-05", to: "2028-02-28" });
    expect(out.entries.map((e: any) => e.status)).toEqual(["paid"]);
  });
});

const scheduleSetup = async () => {
  const f = await setup();
  const send = async () => {
    await f.call("save_schedule_entry", {
      entries: [
        {
          kind: "bill",
          name: "City Power",
          amount_cents: -9_000,
          cadence: { every: "month", interval: 1, day: 5 },
          anchor: "2028-02-05",
        },
      ],
    });
  };
  return { ...f, send };
};
