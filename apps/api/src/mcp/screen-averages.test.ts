import {
  cashFlowViews,
  categoryAverages,
  categoryPace,
  historyStart,
  periodOf,
  type Snapshot,
  usualByCategory,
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
import { getPlan } from "./tools/read/plan.ts";
import { getSpending } from "./tools/read/spending.ts";

const TODAY = "2030-12-15";
const NOW = new Date(`${TODAY}T12:00:00Z`);
const EXACT = { whole: false };
const START = historyStart(TODAY);
const MONTHS = ["2029-02", "2029-12", "2030-01", "2030-03", "2030-05", "2030-12"];

const setup = async () => {
  const f = await writeFixture();
  await f.ledger.upsertCategories([makeCategory({ id: "pay", name: "Pay", kind: "income" })]);
  const rows = Array.from({ length: 48 }, (_, i) => {
    const month = `${2027 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
    return [
      makeTransaction({
        id: `in${month}`,
        date: `${month}-01`,
        categoryId: "pay",
        amountCents: 100_000 + 100 * i,
        merchant: "Harbor Works",
      }),
      ...["04", "13", "22"].map((day) =>
        makeTransaction({
          id: `out${month}-${day}`,
          date: `${month}-${day}`,
          categoryId: "c1",
          amountCents: -1_000 - 50 * i,
        }),
      ),
    ];
  }).flat();
  await f.ledger.upsertTransactions(rows);
  const loaded: Snapshot = await f.ledger.snapshot(START, TODAY);
  const screen = { ...loaded, accounts: loaded.accounts.filter((a) => !a.hidden) };
  const whole: Snapshot = await f.ledger.snapshot("0000-01-01", TODAY);
  const tool = async (t: Parameters<typeof call>[0], args: object) => {
    const { ctx } = testContext({ db: f.db, now: NOW });
    return (await call(t, args, ctx)).data as any;
  };
  return { screen, whole, tool };
};

describe("an average or a usual is the one the screen shows", () => {
  it.each(MONTHS)("in the plan for %s", async (month) => {
    const { screen, tool } = await setup();
    const out = await tool(getPlan, { month, response_format: "detailed" });
    expect(out.averages.map((a: any) => [a.category_id, a.avg_month_cents])).toEqual(
      categoryAverages(withoutBillMoney(screen), month, TODAY)
        .filter((a) => a.avgMonthCents > 0)
        .map((a) => [a.categoryId, a.avgMonthCents]),
    );
  });

  it.each(MONTHS.slice(2))("on the category page for %s", async (month) => {
    const { screen, tool } = await setup();
    const out = await tool(getSpending, { month, category: "c1" });
    expect(out.category_page.avg_month_cents).toBe(
      categoryPace(screen, "c1", month, TODAY).avgMonthCents,
    );
  });

  it.each(MONTHS)("in the spending rows for %s", async (month) => {
    const { screen, tool } = await setup();
    const { start: from, end: to } = periodOf("month", `${month}-01`);
    const out = await tool(getSpending, { month });
    expect(out.rows.map((r: any) => [r.category_id, r.usual_cents])).toEqual(
      usualByCategory(screen, from, to, TODAY)
        .filter((f) => f.spentCents !== 0 || f.usualCents !== null)
        .map((f) => [f.categoryId, f.usualCents]),
    );
  });

  it.each(MONTHS)("in the cash flow rows for %s", async (month) => {
    const { screen, tool } = await setup();
    const { start, end } = periodOf("month", `${month}-01`);
    const views = cashFlowViews(screen, start, end, TODAY, EXACT);
    const args = { from_month: month, to_month: month, period: "month", date: `${month}-10` };
    const out = await tool(getCashFlow, args);
    expect(out.period.rows.map((r: any) => [r.label, r.avg_cents, r.usual_cents])).toEqual(
      views.soFar.nodes.map((n) => [n.label, n.avgCents, n.usualCents]),
    );
  });

  it.each([2029, 2030])("in the spending year section for %i", async (year) => {
    const { screen, tool } = await setup();
    const view = yearView(screen, year, TODAY, START, undefined, EXACT);
    const out = (await tool(getSpending, { year })).year_view;
    expect(out.avg_month_cents).toBe(view.avgCents);
    expect(out.changes.map((c: any) => [c.name, c.change_cents])).toEqual(
      view.changes.map((c) => [c.name, c.deltaCents]),
    );
  });

  it.each([
    ["week", "2029-12-03"],
    ["week", "2030-03-11"],
    ["month", "2029-02-10"],
    ["month", "2029-12-10"],
    ["year", "2029-06-01"],
    ["year", "2030-06-01"],
    ["day", "2029-12-04"],
  ] as const)("in the whole cash flow %s of %s", async (kind, date) => {
    const { screen, tool } = await setup();
    const { start, end } = periodOf(kind, date);
    const views = cashFlowViews(screen, start, end, TODAY, EXACT);
    const args = { from_month: "2030-12", to_month: "2030-12", period: kind, date };
    const { period } = await tool(getCashFlow, args);
    const { soFar, projected } = views;
    expect([period.income_cents, period.spending_cents, period.expected_income_cents]).toEqual([
      soFar.headline.incomeCents,
      soFar.headline.spentCents,
      soFar.expectedIncomeCents,
    ]);
    expect(period.projected.saved_cents).toBe(projected.headline.savedCents);
    expect(period.rows.map((r: any) => [r.label, r.cents, r.avg_cents, r.usual_cents])).toEqual(
      soFar.nodes.map((n) => [n.label, n.valueCents, n.avgCents, n.usualCents]),
    );
  });

  it("in a week the screen holds no rows for, from the whole history", async () => {
    const { whole, tool } = await setup();
    const { start, end } = periodOf("week", "2029-03-12");
    const views = cashFlowViews(whole, start, end, TODAY, EXACT);
    const args = { from_month: "2030-12", to_month: "2030-12", period: "week" };
    const { period } = await tool(getCashFlow, { ...args, date: "2029-03-12" });
    expect(views.soFar.headline.spentCents).toBeGreaterThan(0);
    expect(period.spending_cents).toBe(views.soFar.headline.spentCents);
  });
});
