import {
  categoryAverages,
  historyStart,
  planView,
  type Snapshot,
  type Transaction,
  withoutBillMoney,
  yearView,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeCategory, makeStream, makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import { scheduledSnapshot } from "../db/scheduled-snapshot.ts";
import { getPlan } from "./tools/read/plan.ts";
import { getSpending } from "./tools/read/spending.ts";

const TODAY = "2030-12-15";
const START = historyStart(TODAY);
const EXACT = { whole: false };
const row = (date: string, amountCents: number, over: Partial<Transaction> = {}) =>
  makeTransaction({
    id: `${date}${amountCents}${over.merchant ?? ""}`,
    date,
    amountCents,
    categoryId: "c1",
    ...over,
  });

const setup = async (
  rows: Transaction[],
  after?: (f: Awaited<ReturnType<typeof writeFixture>>) => Promise<unknown>,
) => {
  const f = await writeFixture();
  await f.ledger.upsertCategories([
    makeCategory({ id: "rent", name: "Rent", variability: "fixed" }),
  ]);
  await f.ledger.upsertTransactions(rows);
  await after?.(f);
  const loaded: Snapshot = await scheduledSnapshot(f.ledger, START, TODAY);
  const screen = { ...loaded, accounts: loaded.accounts.filter((a) => !a.hidden) };
  const tool = async (t: Parameters<typeof call>[0], args: object) => {
    const { ctx } = testContext({ db: f.db, now: new Date(`${TODAY}T12:00:00Z`) });
    return (await call(t, args, ctx)).data as any;
  };
  return { screen, tool };
};

describe("periods the app can open, where rows are uneven", () => {
  it("nets a linked payback in last year as the year section does", async () => {
    const charge = row("2029-11-10", -20_000, { categoryId: "rent" });
    const back = row("2029-11-12", 8_000, { categoryId: null });
    const { screen, tool } = await setup(
      [row("2029-10-05", -1_000), charge, back, row("2029-12-05", -1_000)],
      (f) => f.ledger.createPaybackLink(charge.id, back.id),
    );
    const view = yearView(screen, 2029, TODAY, START, undefined, EXACT);
    const out = (await tool(getSpending, { year: 2029 })).year_view;
    expect([out.total_cents, out.months[10].spent_cents]).toEqual([
      view.totalCents,
      view.months[10]?.cents,
    ]);
  });

  it("averages the year from the same months as the year section", async () => {
    const { screen, tool } = await setup([
      row("2029-10-05", -9_000),
      ...[1, 2, 3, 4, 5, 6].map((m) => row(`2030-0${m}-05`, -1_000 * m)),
    ]);
    const view = yearView(screen, 2030, TODAY, START, "2030-06", EXACT);
    const out = (await tool(getSpending, { year: 2030, month: "2030-06" })).year_view;
    expect(out.avg_month_cents).toBe(view.avgCents);
  });

  it("averages a budget month from the same rows as the Budget screen", async () => {
    const months = [
      "2029-07",
      "2029-08",
      "2029-09",
      "2029-10",
      "2029-11",
      "2029-12",
      "2030-01",
      "2030-02",
      "2030-03",
      "2030-04",
      "2030-05",
      "2030-06",
    ];
    const { screen, tool } = await setup(
      months.map((m) => row(`${m}-03`, -30_000, { categoryId: null, merchant: "Beta" })),
      (f) =>
        f.ledger.replaceRecurring("detected", [
          makeStream({
            id: "beta|",
            merchant: "Beta",
            categoryId: "rent",
            amountCents: -30_000,
            lastDate: "2030-06-03",
            nextDate: "2030-07-03",
          }),
        ]),
    );
    const out = await tool(getPlan, { month: "2029-12", response_format: "detailed" });
    expect(out.averages.map((a: any) => [a.category_id, a.avg_month_cents])).toEqual(
      categoryAverages(withoutBillMoney(screen), "2029-12", TODAY)
        .filter((a) => a.avgMonthCents > 0)
        .map((a) => [a.categoryId, a.avgMonthCents]),
    );
  });

  it("plans the first loaded month's bills as the Budget screen does", async () => {
    const months = ["2029-07", "2029-08", "2029-09", "2029-10", "2029-11", "2029-12"];
    const { screen, tool } = await setup(
      months.map((m, i) =>
        row(`${m}-03`, -30_000 - 1_000 * i, { categoryId: "rent", merchant: "Beta" }),
      ),
      (f) =>
        f.ledger.replaceRecurring("detected", [
          makeStream({
            id: "beta|",
            merchant: "Beta",
            categoryId: "rent",
            amountCents: -35_000,
            lastDate: "2029-12-03",
            nextDate: "2030-01-03",
          }),
        ]),
    );
    const out = await tool(getPlan, { month: "2029-12" });
    const lines = planView(screen, "2029-12", { ...EXACT, showUnused: false }).sections;
    expect(out.lines.map((l: any) => [l.category_id, l.planned_cents, l.left_cents])).toEqual(
      lines.flatMap((sec) => sec.rows.map((r) => [r.id, r.planCents, r.leftCents])),
    );
  });
});
