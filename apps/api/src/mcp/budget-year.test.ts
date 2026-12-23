import {
  categoryAverages,
  historyStart,
  type Snapshot,
  withoutBillMoney,
  yearView,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { getPlan } from "./tools/read/plan.ts";
import { getSpending } from "./tools/read/spending.ts";

const TODAY = "2030-02-01";
const NOW = new Date(`${TODAY}T12:00:00Z`);

const setup = async (bills = false) => {
  const f = await writeFixture();
  await f.ledger.upsertTransactions(
    ["2029-03-07", "2029-06-05", "2029-11-09", "2029-12-09", "2030-01-12"].map((date, i) =>
      makeTransaction({ id: `y${i}`, date, categoryId: "c1", amountCents: -1000 * (i + 1) - 7 }),
    ),
  );
  if (bills) {
    const months = ["2029-10", "2029-11", "2029-12", "2030-01"];
    await f.ledger.upsertTransactions(
      months.map((m) =>
        makeTransaction({
          id: `b${m}`,
          date: `${m}-05`,
          merchant: "Tide Club",
          categoryId: "c1",
          amountCents: -1234,
        }),
      ),
    );
    await f.call("save_schedule_entry", {
      entries: [
        {
          kind: "bill",
          name: "Tide Club",
          category_id: "c1",
          amount_cents: -1234,
          cadence: { every: "month", interval: 1, day: 5 },
          anchor: "2029-10-05",
        },
      ],
    });
  }
  const env = { DB: f.db } as unknown as Env;
  const res = await buildApp(env, () => ({ verify: async () => true })).request(
    `/api/snapshot?from=${historyStart(TODAY)}&to=${TODAY}`,
    { headers: { "cf-access-jwt-assertion": "t" } },
    env,
  );
  const snapshot = (await res.json()) as Snapshot;
  const ctx = () => testContext({ db: f.db, now: NOW }).ctx;
  return { f, snapshot, ctx };
};

describe("the budget's average month view", () => {
  it("gives each category's averages the screen lists", async () => {
    const { snapshot, ctx } = await setup();
    const rows = categoryAverages(snapshot, "2030-02", TODAY).filter((a) => a.avgMonthCents > 0);
    expect(rows.length).toBeGreaterThan(0);
    const { data } = await call(getPlan, { response_format: "detailed" }, ctx());
    expect(data.averages).toEqual(
      rows.map((a) => ({
        category_id: a.categoryId,
        avg_month_cents: a.avgMonthCents,
        avg_to_date_cents: a.avgToDateCents,
      })),
    );
    expect((await call(getPlan, {}, ctx())).data.averages).toBeUndefined();
  });
});

describe("an average month beside a bill", () => {
  it("leaves the bill's money to the bill, as the screen does", async () => {
    const { snapshot, ctx } = await setup(true);
    const shown = categoryAverages(withoutBillMoney(snapshot), "2030-02", TODAY);
    const counted = categoryAverages(snapshot, "2030-02", TODAY);
    expect(shown).not.toEqual(counted);
    const { data } = await call(getPlan, { response_format: "detailed" }, ctx());
    expect(data.averages).toEqual(
      shown
        .filter((a) => a.avgMonthCents > 0)
        .map((a) => ({
          category_id: a.categoryId,
          avg_month_cents: a.avgMonthCents,
          avg_to_date_cents: a.avgToDateCents,
        })),
    );
  });
});

describe("the spending year section", () => {
  it.each([
    [2029, undefined],
    [2030, "2030-01"],
  ])("gives %s as the screen draws it", async (year, month) => {
    const { snapshot, ctx } = await setup();
    const view = yearView(snapshot, year, TODAY, historyStart(TODAY), month, { whole: false });
    const { data } = await call(getSpending, { year, ...(month ? { month } : {}) }, ctx());
    expect(view.totalCents).toBeGreaterThan(0);
    expect(data.year_view).toEqual({
      total_cents: view.totalCents,
      avg_month_cents: view.avgCents,
      months: view.months.map((m) => ({ month: m.month, spent_cents: m.cents })),
      changes: view.changes.map((c) => ({
        name: c.name,
        spent_cents: c.cents,
        change_cents: c.deltaCents,
      })),
    });
  });
});
