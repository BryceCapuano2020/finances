import { addDays, addMonths, periodOf, type Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import {
  makeAccount,
  makeCategory,
  makeInsight,
  makeStream,
  makeTransaction,
} from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { assistant } from "../../test/mcp/bank.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import { d1Ledger } from "../db/ledger.ts";
import type { ToolDef } from "./contract.ts";
import { TOOLS } from "./registry.ts";

const TODAY = "2030-12-15";
const NOW = `${TODAY}T12:00:00Z`;
const GRANTED = ["a1", "a3", "a5"];
const ACCOUNTS = ["a1", "a2", "a3", "a4"];
const INVESTMENTS = ["a5", "a6"];
const EVERY = [...ACCOUNTS, ...INVESTMENTS];
const MONTHS = Array.from({ length: 30 }, (_, i) => addMonths("2028-07", i));
const CATEGORIES = ["c1", "c2", "pay", "move", null];
const AMOUNTS = [-9_000, -4_000, -2_500, -1_200, 2_500, 4_000, 9_000];

const seeded = (seed: number) => {
  let state = seed;
  return (n: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % n;
  };
};

const household = (seed: number) => {
  const next = seeded(seed);
  const rows = MONTHS.flatMap((month) =>
    ACCOUNTS.flatMap((accountId) =>
      Array.from({ length: 3 }, (_, i) =>
        makeTransaction({
          id: `${["monarch:", "plaid:", ""][i]}${month}-${accountId}-${i}`,
          date: `${month}-${String(1 + next(14)).padStart(2, "0")}`,
          accountId,
          categoryId: CATEGORIES[next(CATEGORIES.length)] ?? null,
          amountCents: AMOUNTS[next(AMOUNTS.length)] ?? -1_000,
          merchant: ["Market", "Depot", "Friend", "Employer"][next(4)] ?? "Market",
          pending: i === 0 && next(2) === 0,
        }),
      ),
    ),
  );
  const charges = rows.filter((t) => t.amountCents < 0);
  const credits = rows.filter((t) => t.amountCents > 0);
  const taken = new Set<string>();
  const pick = (from: Transaction[]) => from[next(from.length)] as Transaction;
  const waiting = charges.filter((t) => t.pending);
  const links = [
    ...waiting.slice(0, 20).map((t) => [t, pick(credits)] as const),
    ...Array.from({ length: 40 }, () => [pick(charges), pick(credits)] as const),
  ].filter(([a, b]) => {
    if (taken.has(a.id) || taken.has(b.id)) return false;
    taken.add(a.id).add(b.id);
    return true;
  });
  return { rows, links };
};

const DAYS = Array.from({ length: 45 }, (_, i) => addDays("2030-11-01", i));

const invest = async (db: D1Database, ledger: ReturnType<typeof d1Ledger>, ids: string[]) => {
  await ledger.upsertAccounts(
    ids.map((id) => makeAccount({ id, externalId: id, name: `Account ${id}`, type: "investment" })),
  );
  for (const id of ids) {
    const size = id === "a5" ? 1 : 7;
    await ledger.recordBalances(
      DAYS.map((date, i) => ({ accountId: id, date, balanceCents: size * (50_000 + i * 100) })),
    );
    await ledger.replaceHoldings(id, [
      {
        accountId: id,
        symbol: "VTI",
        quantity: size,
        valueCents: size * 54_400,
        costBasisCents: size * 40_000,
      },
    ]);
    await db
      .prepare(
        "INSERT INTO investment_flows (plaid_id, account_id, date, amount_cents) VALUES (?, ?, ?, ?)",
      )
      .bind(`flow-${id}`, id, "2030-11-10", size * 1_000)
      .run();
  }
  for (const [i, date] of DAYS.entries())
    await db
      .prepare("INSERT OR IGNORE INTO prices (symbol, date, close_cents) VALUES ('SPY', ?, ?)")
      .bind(date, 40_000 + i * 50)
      .run();
};

const spanOf = (kind: "day" | "week" | "year", on: string) => {
  const { start, end } = periodOf(kind, on);
  return { from: start, to: end };
};

const build = async (seed: number, accounts: string[]) => {
  const db = testD1();
  let n = 0;
  const ledger = d1Ledger(
    db,
    () => NOW,
    () => `id${n++}`,
  );
  await ledger.upsertAccounts(
    accounts.map((id) =>
      makeAccount({ id, externalId: id, name: `Account ${id}`, source: "plaid" }),
    ),
  );
  await ledger.upsertCategories([
    makeCategory({ id: "c1", name: "Food" }),
    makeCategory({ id: "c2", name: "Home" }),
    makeCategory({ id: "pay", name: "Salary", group: "Income", kind: "income" }),
    makeCategory({ id: "move", name: "Moves", group: "Moves", kind: "transfer" }),
  ]);
  const { rows, links } = household(seed);
  const held = rows.filter((t) => accounts.includes(t.accountId));
  await ledger.upsertTransactions(held);
  const ids = new Set(held.map((t) => t.id));
  for (const [charge, back] of links)
    if (ids.has(charge.id) && ids.has(back.id)) await ledger.createPaybackLink(charge.id, back.id);
  await ledger.setBudgetLine("2030-12", "c1", 30_000);
  await invest(
    db,
    ledger,
    INVESTMENTS.filter((id) => accounts.includes(id)),
  );
  await ledger.saveInsights(
    accounts
      .filter((id) => !GRANTED.includes(id))
      .map((id) => makeInsight({ key: `about-${id}`, title: `Account ${id} holds a sum` })),
  );
  await ledger.replaceRecurring(
    "detected",
    accounts.map((id) =>
      makeStream({ id: `club-${id}|`, merchant: `Club ${id}`, accountId: id, categoryId: "c1" }),
    ),
  );
  return db;
};

const ASKED: Record<string, object[]> = {
  get_overview: [{ response_format: "detailed" }],
  get_plan: ["2029-02", "2029-12", "2030-06", "2030-12"].map((month) => ({
    month,
    response_format: "detailed",
  })),
  get_spending: [
    spanOf("day", "2029-02-03"),
    spanOf("week", "2030-11-05"),
    spanOf("year", "2029-05-01"),
    { month: "2029-02" },
    { month: "2030-12", category: "c1" },
    { year: 2029, month: "2029-03" },
    { year: 2030 },
    { merchant: "Market" },
    { pace: "month", date: "2030-11-01" },
    { pace: "year", date: "2029-06-01" },
    { from: "2028-09-01", to: "2029-04-30" },
  ],
  get_cash_flow: [
    { from_month: "2028-09", to_month: "2030-12" },
    { from_month: "2030-12", to_month: "2030-12", period: "year", date: "2029-05-01" },
  ],
  search_transactions: [
    { from: "2029-01-01", to: "2029-06-30", limit: 200 },
    { from: "2030-07-01", to: "2030-12-31", limit: 200 },
  ],
  list_accounts: [{}],
  get_review_queue: [{}],
  get_paybacks: [{}],
  get_recurring: [{}],
  get_schedule: [{}],
  get_reference: [{}],
  find_duplicates: [{}],
  get_investments: [
    {},
    { series: true },
    { series: true, interval: "day", from: "2030-11-01", to: "2030-12-15" },
  ],
  get_holdings: [{}, { from: "2030-11-01", to: "2030-12-15" }],
};

const REFUSED = ["list_connections", "get_bank_matches", "export_data"];

const UNCOMPARED: Record<string, string> = {
  get_net_worth: "a limited connection gets no net worth series",
  list_changes: "the change log is the household's own history",
  get_run: "needs a run that changed rows",
};

const answers = async (db: D1Database, accountIds: "all" | string[]) => {
  const out: Record<string, unknown> = {};
  for (const [name, asked] of Object.entries(ASKED))
    for (const args of asked) {
      const tool = TOOLS.find((t) => t.name === name) as ToolDef;
      const { ctx } = testContext({ db, now: new Date(NOW), accountIds });
      const { data } = await call(tool, args, ctx);
      const { sync: _, ...figures } = data as Record<string, unknown>;
      out[`${name} ${JSON.stringify(args)}`] = figures;
    }
  return out;
};

describe("a connection limited to some accounts", () => {
  it("is asked every read tool, or the reason is named", () => {
    const reads = TOOLS.filter((t) => t.scope === "ledger:read").map((t) => t.name);
    const covered = [...Object.keys(ASKED), ...Object.keys(UNCOMPARED), ...REFUSED];
    expect(reads.filter((name) => !covered.includes(name))).toEqual([]);
  });

  it.each(REFUSED)("is refused %s", async (name) => {
    const tool = TOOLS.find((t) => t.name === name) as ToolDef;
    const { ctx } = testContext({ db: testD1(), now: new Date(NOW), accountIds: GRANTED });
    const out = await call(tool, name === "get_bank_matches" ? { connection: "item-1" } : {}, ctx);
    expect(out.data).toMatchObject({ error: { code: "account_not_allowed" } });
  });

  it.each([7, 1_234])(
    "reads what a household with only those accounts reads, seed %i",
    async (seed) => {
      const whole = await answers(await build(seed, EVERY), GRANTED);
      const alone = await answers(await build(seed, GRANTED), "all");
      const said = JSON.stringify(alone);
      expect(said).toContain('"never_posted":true');
      expect(said).toContain('"value_cents":54400');
      for (const key of Object.keys(alone)) expect.soft(whole[key], key).toEqual(alone[key]);
    },
    60_000,
  );

  it.each([7, 1_234])(
    "is told the spent figure that household is told in a dry run, seed %i",
    async (seed) => {
      const ids = household(seed)
        .rows.filter((t) => GRANTED.includes(t.accountId) && t.date.startsWith(NOW.slice(0, 7)))
        .map((t) => t.id);
      const exclude = { ids, set: { counts_as_spending: false }, dry_run: true };
      const told = async (accounts: string[], accountIds: "all" | string[]) => {
        const db = await build(seed, accounts);
        const call = assistant(db, { DB: db } as never, {} as never, new Date(NOW));
        const out = await call("update_transactions", exclude, accountIds);
        expect(out.ok, JSON.stringify(out)).toBe(true);
        return out.value.report;
      };
      const alone = await told(GRANTED, "all");
      expect(alone).toMatchObject([{ figure: "spent" }]);
      expect(await told(ACCOUNTS, GRANTED)).toEqual(alone);
    },
    60_000,
  );
});
