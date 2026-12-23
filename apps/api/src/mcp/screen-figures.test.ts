import { DEMO_TODAY, demoSnapshot, netWorthView } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { validateOutput } from "../../test/mcp/validate-output.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call, fakeLedger, readContext } from "../../test/mcp-read.ts";
import { scheduleFixture } from "../../test/schedule.ts";
import { getInvestments } from "./tools/read/investments.ts";
import { getNetWorth } from "./tools/read/networth.ts";
import { getSchedule } from "./tools/read/schedule.ts";
import { searchTransactions } from "./tools/read/transactions.ts";

const NOW = new Date("2030-02-01T12:00:00Z");

describe("net worth change", () => {
  it("is the change the Wealth screen shows for the range, not last less first", async () => {
    const { data } = await call(getNetWorth, { range: "3M" });
    const points = await fakeLedger().netWorth("1970-01-01", DEMO_TODAY, { backfill: true });
    const view = netWorthView(points, demoSnapshot().accounts, DEMO_TODAY, "3M", { whole: false });
    expect(data.change).toEqual({
      start_date: view.startDate,
      start_cents: view.startCents,
      current_cents: view.currentCents,
      change_cents: view.changeCents,
      left_out: view.leftOut,
    });
    expect(validateOutput(getNetWorth, data)).toBeNull();
  });
});

describe("investment returns the screen hides", () => {
  it("sends none when an investment account is out of date", async () => {
    const snapshot = demoSnapshot();
    const accounts = snapshot.accounts.map((a) =>
      a.type === "investment"
        ? { ...a, updatedAt: "2020-01-01T00:00:00Z", bankLastReportedOn: "2020-01-01" }
        : a,
    );
    const { data } = await call(
      getInvestments,
      {},
      readContext({ snapshot: { ...snapshot, accounts } }),
    );
    expect(data).toMatchObject({
      returns_trusted: false,
      twr_pct: null,
      twr_annualized_pct: null,
      benchmark: null,
      net_contributions_untrusted: true,
    });
  });
});

describe("an ended schedule entry", () => {
  it("reads as ended with no next date, as the schedule screen shows it", async () => {
    const f = await scheduleFixture();
    await f.call("save_schedule_entry", {
      entries: [
        {
          kind: "bill",
          name: "Old Gym",
          amount_cents: -2_000,
          cadence: { every: "month", interval: 1, day: 3 },
          anchor: "2029-01-03",
          ends_on: "2029-12-03",
        },
      ],
    });
    const { ctx } = testContext({ db: f.db, now: NOW });
    const { data } = await call(getSchedule, {}, ctx);
    expect(data.entries).toMatchObject([{ status: "ended", next_due: null }]);
    expect(validateOutput(getSchedule, data)).toBeNull();
  });
});

describe("a new expense category", () => {
  it("is flexible and joins the group as written before, as the app saves it", async () => {
    const f = await writeFixture();
    await f.ledger.upsertCategories([makeCategory({ id: "c3", name: "Dining", group: "Food" })]);
    const made = await f.call("save_category", {
      name: "Snacks",
      group: "food",
      kind: "expense",
    });
    expect(made.ok).toBe(true);
    const row = await f.db
      .prepare("SELECT variability, grp FROM categories WHERE name = 'Snacks'")
      .first();
    expect(row).toEqual({ variability: "flexible", grp: "Food" });
  });
});

describe("rows still to review", () => {
  it("leave out pending rows, in search and in a bulk write", async () => {
    const f = await writeFixture();
    await f.ledger.upsertTransactions([
      makeTransaction({ id: "p1", date: "2030-01-20", pending: true }),
    ]);
    const { ctx } = testContext({ db: f.db, now: NOW });
    const { data } = await call(searchTransactions, { reviewed: false }, ctx);
    expect(JSON.stringify(data.rows)).not.toContain('"p1"');
    const dry = await f.call("update_transactions", {
      query: { reviewed: false },
      set: { reviewed: true },
      dry_run: true,
    });
    expect(JSON.stringify(dry)).not.toContain('"p1"');
  });
});

describe("net worth change on the real ledger", () => {
  it("leaves out an account that stopped reporting, as the screen does", async () => {
    const f = await writeFixture();
    const stale = makeAccount({
      id: "a5",
      source: "plaid",
      externalId: "x5",
      name: "Quiet",
      balanceCents: 70_000,
      updatedAt: "2029-10-01T00:00:00Z",
      bankLastReportedOn: "2029-10-01",
    });
    await f.ledger.upsertAccounts([stale]);
    await f.ledger.recordBalances([
      { accountId: "a5", date: "2029-09-01", balanceCents: 10_000 },
      { accountId: "a5", date: "2029-12-01", balanceCents: 70_000 },
    ]);
    const { ctx } = testContext({ db: f.db, now: NOW });
    const { data } = await call(getNetWorth, { range: "6M" }, ctx);
    const points = await f.ledger.netWorth("1970-01-01", "2030-02-01", {
      backfill: true,
      perAccount: true,
    });
    const view = netWorthView(points, await f.ledger.accounts(), "2030-02-01", "6M", {
      whole: false,
    });
    expect(view.leftOut).not.toBeNull();
    expect(data.change).toMatchObject({
      change_cents: view.changeCents,
      left_out: view.leftOut,
    });
  });
});

describe("a bulk write over rows still to review", () => {
  it("refuses more than 500 posted rows even when pending rows sort first", async () => {
    const f = await writeFixture();
    const rows = (n: number, prefix: string, date: string, pending: boolean) =>
      Array.from({ length: n }, (_, i) => makeTransaction({ id: `${prefix}${i}`, date, pending }));
    await f.ledger.upsertTransactions([
      ...rows(510, "n", "2030-01-20", false),
      ...rows(120, "w", "2030-01-30", true),
    ]);
    const out = await f.call("update_transactions", {
      query: { reviewed: false },
      set: { reviewed: true },
      dry_run: true,
    });
    expect(out).toMatchObject({ ok: false, error: { code: "too_many_rows" } });
  });
});

describe("a category edit", () => {
  it("settles variability from the category it ends up as", async () => {
    const f = await writeFixture();
    await f.ledger.upsertCategories([
      makeCategory({ id: "p1", name: "Pay", kind: "income", variability: null }),
    ]);
    const stored = (name: string) =>
      f.db
        .prepare("SELECT variability, rollover FROM categories WHERE name = ?")
        .bind(name)
        .first();
    await f.call("save_category", { name: "Snacks", group: "Food" });
    expect(await stored("Snacks")).toMatchObject({ variability: "flexible" });
    await f.call("save_category", { id: "p1", variability: "fixed", rollover: true });
    expect(await stored("Pay")).toEqual({ variability: null, rollover: 0 });
    await f.call("save_category", { id: "p1", kind: "expense" });
    expect(await stored("Pay")).toMatchObject({ variability: "flexible" });
  });
});

describe("a bill that went quiet", () => {
  it("has no next date and no late status, as the screen shows it", async () => {
    const f = await scheduleFixture();
    await f.ledger.upsertTransactions(
      ["2029-09-05", "2029-10-05", "2029-11-05"].map((date) =>
        makeTransaction({ id: date, date, merchant: "Tide Club" }),
      ),
    );
    await f.call("save_schedule_entry", {
      entries: [
        {
          kind: "bill",
          name: "Tide Club",
          amount_cents: -1_234,
          cadence: { every: "month", interval: 1, day: 5 },
          anchor: "2029-09-05",
        },
      ],
    });
    const { ctx } = testContext({ db: f.db, now: NOW });
    const { data } = await call(getSchedule, {}, ctx);
    expect(data.entries).toMatchObject([
      { problem: { type: "quiet" }, next_due: null, status: null },
    ]);
  });
});
