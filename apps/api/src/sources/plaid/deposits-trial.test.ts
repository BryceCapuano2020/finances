import { addDays, investmentReturns, todayIso } from "@finances/core";
import fc from "fast-check";
import { expect, it } from "vitest";
import { makeAccount } from "../../../test/builders.ts";
import { testD1 } from "../../../test/d1.ts";
import { investmentInput } from "../../db/investment-input.ts";
import { d1Ledger } from "../../db/ledger.ts";
import type { PlaidApi } from "./client.ts";
import { syncFlows } from "./flows.ts";

const FIRST = "2030-01-01";
const DAYS = 140;
const IDS = ["plaid:a1", "plaid:a2"];
const day = (i: number) => addDays(FIRST, i);

interface Row {
  account: string;
  at: number;
  cents: number;
  kind: "deposit" | "dividend";
}

const answer = (rows: Row[]) =>
  rows.map((r) => ({
    investment_transaction_id: `${r.account}-${r.at}-${r.kind}`,
    account_id: r.account,
    date: day(r.at),
    amount: -r.cents / 100,
    quantity: 0,
    type: "cash",
    subtype: r.kind,
  }));

const history = fc.record({
  rows: fc.uniqueArray(
    fc.record({
      account: fc.constantFrom("a1", "a2"),
      at: fc.integer({ min: 0, max: DAYS - 1 }),
      cents: fc.integer({ min: 100, max: 50_000 }),
      kind: fc.constantFrom("deposit" as const, "dividend" as const),
    }),
    { maxLength: 60, size: "max", selector: (r) => `${r.account} ${r.at}` },
  ),
  market: fc.array(fc.integer({ min: -900, max: 900 }), { minLength: DAYS, maxLength: DAYS }),
  outages: fc.array(
    fc.record({
      from: fc.integer({ min: 1, max: DAYS - 1 }),
      length: fc.oneof(fc.integer({ min: 10, max: 30 }), fc.integer({ min: 1, max: 110 })),
      kind: fc.constantFrom("flows" as const, "everything" as const),
    }),
    { maxLength: 4 },
  ),
  lookback: fc.constantFrom(14, 21, 28, 30, 90, 365),
  linked: fc.integer({ min: 0, max: 40 }),
  from: fc.integer({ min: 0, max: DAYS / 2 }),
  look: fc.integer({ min: DAYS / 2, max: DAYS - 1 }),
});

type History = typeof history extends fc.Arbitrary<infer T> ? T : never;

const trueValue = (h: History, account: string, at: number) =>
  10_000_000 +
  h.market.slice(0, at + 1).reduce((sum, m) => sum + m * 100, 0) +
  h.rows
    .filter((r) => r.account === account && r.kind === "deposit" && r.at <= at)
    .reduce((sum, r) => sum + r.cents, 0);

const run = async (h: History) => {
  const db = testD1();
  const ledger = d1Ledger(db, () => `${FIRST}T12:00:00Z`);
  const balances: { account: string; at: number }[] = [];
  const last = Math.max(h.linked, h.look);
  for (let at = h.linked; at <= last; at++) {
    const down = h.outages.filter((o) => at >= o.from && at < o.from + o.length);
    if (down.some((o) => o.kind === "everything")) continue;
    await ledger.upsertAccounts(
      IDS.map((id) =>
        makeAccount({
          id,
          externalId: id.slice(6),
          type: "investment",
          source: "plaid",
          balanceCents: trueValue(h, id.slice(6), at),
          updatedAt: `${day(at)}T12:00:00Z`,
        }),
      ),
    );
    await ledger.recordBalances(
      IDS.map((id) => ({
        accountId: id,
        date: day(at),
        balanceCents: trueValue(h, id.slice(6), at),
      })),
    );
    balances.push(...IDS.map((account) => ({ account, at })));
    const api: PlaidApi = async (_, body) => {
      if (down.length) throw new Error("down");
      const { start_date } = body as { start_date: string };
      const rows = h.rows.filter(
        (r) => r.at <= at && r.at >= at - h.lookback && day(r.at) >= start_date,
      );
      return {
        investment_transactions: answer(rows),
        total_investment_transactions: rows.length,
      } as never;
    };
    await syncFlows(
      api,
      db,
      "access",
      ["a1", "a2"],
      todayIso(new Date(`${day(at)}T12:00:00Z`)),
    ).catch(() => 0);
  }
  return { ledger, balances };
};

// An account that is paid into on a steady beat, seldom or often.
const beat = (account: "a1" | "a2", every: number): History["rows"] =>
  Array.from({ length: Math.ceil(DAYS / every) }, (_, i) => ({
    account,
    at: i * every,
    cents: 2_500,
    kind: "deposit",
  }));

const quiet = fc
  .record({ base: history, every: fc.constantFrom(7, 14, 30, 31, 90) })
  .map(({ base, every }) => ({
    ...base,
    rows: [...beat("a1", every), ...beat("a2", 90)],
  }));

const indexOf = (date: string) => Math.round((Date.parse(date) - Date.parse(FIRST)) / 86_400_000);

// Runs one history and checks every shown figure against what really happened.
const check = async (h: History) => {
  let shown = 0;
  let missing = 0;
  const { ledger, balances } = await run(h);
  const to = day(Math.max(h.linked, h.look));
  const from = day(Math.min(h.from, indexOf(to)));
  const input = await investmentInput(ledger, from, to);
  const { accounts, portfolio } = investmentReturns(input, from, to);
  for (const row of accounts) {
    if (row.marketChangeCents === null) {
      missing += 1;
      continue;
    }
    shown += 1;
    const account = row.accountId.slice(6);
    const balanceDay = (date: string) =>
      Math.max(
        ...balances
          .filter((b) => b.account === row.accountId && day(b.at) <= date)
          .map((b) => b.at),
      );
    const start = balanceDay(row.startDate as string);
    const end = balanceDay(row.asOf);
    const deposits = h.rows
      .filter((r) => r.account === account && r.kind === "deposit")
      .filter((r) => r.at > start && r.at <= end)
      .reduce((sum, r) => sum + r.cents, 0);
    expect([row.valueCents, row.startValueCents, row.netContributionsCents]).toEqual([
      trueValue(h, account, end),
      trueValue(h, account, start),
      deposits,
    ]);
    expect(row.startDate && row.startDate >= from).toBe(true);
    expect(portfolio.asOf <= row.asOf).toBe(true);
    expect(addDays(row.asOf, 7) >= to).toBe(true);
  }
  return { shown, missing };
};

it("shows only true figures or none, through outages and a short memory", async () => {
  let shown = 0;
  await fc.assert(
    fc.asyncProperty(fc.oneof(history, quiet), async (h) => {
      shown += (await check(h)).shown;
    }),
    { numRuns: 300, seed: 7 },
  );
  expect(shown).toBeGreaterThan(20);
}, 60_000);

it("never misses a figure while every daily sync works", async () => {
  await fc.assert(
    fc.asyncProperty(quiet, async (h) => {
      const { missing } = await check({ ...h, outages: [], lookback: 365 });
      expect(missing).toBe(0);
    }),
    { numRuns: 100, seed: 7 },
  );
}, 60_000);
