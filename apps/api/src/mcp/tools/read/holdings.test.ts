import { DEMO_TODAY, demoSnapshot, holdingRows, portfolioReturns } from "@finances/core";
import { describe, expect, it } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { call, fakeLedger, readContext } from "../../../../test/mcp-read.ts";
import { investmentInput } from "../../../db/investment-input.ts";
import type { AgentLedger } from "../../contract.ts";
import { getHoldings } from "./holdings.ts";
import { getInvestments } from "./investments.ts";

const FROM = "2026-06-01";
const range = { from: FROM, to: DEMO_TODAY };
const NOW = `${DEMO_TODAY}T08:00:00Z`;

const demo = demoSnapshot();
const invested = demo.accounts.filter((a) => a.type === "investment");
const read = { depositsKnownSince: "2024-01-01", depositsCheckedOn: DEMO_TODAY };

const current = ({ old, unread = false }: { old?: string; unread?: boolean } = {}) => {
  const accounts = demo.accounts.map((a) => ({
    ...a,
    ...(unread ? {} : read),
    updatedAt: a.id === old ? "2026-01-01T00:00:00Z" : NOW,
  }));
  return fakeLedger({ snapshot: { ...demo, accounts } });
};

const ask = async (args: object = range, ledger: AgentLedger = current()) => {
  const { data } = await call(getHoldings, args, readContext({}, { ledger }));
  if (!("error" in (data as object))) expect(validateOutput(getHoldings, data)).toBeNull();
  return data as Record<string, any>;
};

describe("get_holdings", () => {
  it("says whether holdings are loading, failed or fine", async () => {
    const [first, second] = invested;
    const accounts = demo.accounts.map((a) => ({
      ...a,
      ...read,
      updatedAt: NOW,
      ...(a.id === first?.id ? { holdingsMissed: "loading" as const } : {}),
      ...(a.id === second?.id ? { holdingsMissed: "failed" as const } : {}),
    }));
    const data = await ask(range, fakeLedger({ snapshot: { ...demo, accounts } }));
    const states = new Map(data.accounts.map((a: any) => [a.account_id, a.holdings_state]));
    expect(states.get(first?.id)).toBe("loading");
    expect(states.get(second?.id)).toBe("failed");
    expect([...states.values()].filter((v) => v === "ok")).toHaveLength(states.size - 2);
  });

  it("returns the returns and holding rows core computes", async () => {
    const ledger = current();
    const data = await ask(range, ledger);
    const input = await investmentInput(ledger, FROM, DEMO_TODAY);
    const core = portfolioReturns(input, FROM, DEMO_TODAY);
    expect(core.portfolio.marketChangeCents).not.toBeNull();
    expect(data.portfolio).toMatchObject({
      value_cents: core.portfolio.valueCents,
      start_value_cents: core.portfolio.startValueCents,
      net_contributions_cents: core.portfolio.netContributionsCents,
      market_change_cents: core.portfolio.marketChangeCents,
    });
    expect(data.accounts.map((a: any) => [a.account_id, a.market_change_cents])).toEqual(
      core.accounts.map((a) => [a.accountId, a.marketChangeCents]),
    );
    for (const account of invested) {
      const rows = holdingRows(
        demo.holdings.filter((h) => h.accountId === account.id),
        account.balanceCents,
      );
      const listed = data.holdings.filter((h: any) => h.account_id === account.id);
      expect(listed.map((h: any) => [h.symbol, h.share_of_account_pct])).toEqual(
        rows.filter((r) => r.symbol).map((r) => [r.symbol, r.sharePercent]),
      );
      expect(data.accounts.find((a: any) => a.account_id === account.id).cash_cents).toBe(
        rows.find((r) => !r.symbol)?.valueCents ?? 0,
      );
    }
    expect(data.next_cursor).toBeNull();
    expect(Object.keys(data.accounts[0]).sort()).toEqual(
      `account_id as_of balance_cents cash_cents holdings_as_of holdings_state market_change_cents net_contributions_cents
        start_value_cents twr_annualized_pct twr_pct value_cents`.split(/\s+/),
    );
    expect(Object.keys(data.holdings[0]).sort()).toEqual(
      `account_id cost_basis_cents gain_cents gain_pct quantity share_of_account_pct symbol
        value_cents`.split(/\s+/),
    );
  });

  it("agrees with get_investments on the figures both give", async () => {
    const data = await ask();
    const context = readContext({}, { ledger: current() });
    const short = (await call(getInvestments, range, context)).data as Record<string, any>;
    expect(data.portfolio.value_cents).toBe(short.portfolio_value_cents);
    expect(data.portfolio.twr_pct).toBe(short.twr_pct);
    expect(data.portfolio.twr_pct).not.toBeNull();
    expect(data.holdings).toHaveLength(short.holdings.length);
  });

  const moving = (told: boolean) => {
    const [first] = invested;
    const open = (id: string, balanceCents: number) =>
      ({ ...first, ...read, id, balanceCents, updatedAt: NOW }) as never;
    const at = (accountId: string, date: string, balanceCents: number) => ({
      accountId,
      date,
      balanceCents,
    });
    const flow = (accountId: string, amountCents: number) => ({
      accountId,
      date: "2026-09-01",
      amountCents,
    });
    return {
      ...current(),
      accounts: async () => [open("from", 60_000), open("to", 40_000)],
      accountBalances: async () => [
        at("from", FROM, 100_000),
        at("from", "2026-09-01", 60_000),
        at("from", DEMO_TODAY, 60_000),
        at("to", "2026-09-01", 40_000),
        at("to", DEMO_TODAY, 40_000),
      ],
      investmentFlows: async () => [flow("from", -40_000), ...(told ? [flow("to", 40_000)] : [])],
    } as AgentLedger;
  };

  const short = async (ledger: AgentLedger) =>
    (await call(getInvestments, range, readContext({}, { ledger }))).data as Record<string, any>;

  it("totals money moved into a new account once, as get_investments does", async () => {
    const { portfolio } = await ask(range, moving(true));
    expect(portfolio).toMatchObject({
      start_value_cents: 100_000,
      net_contributions_cents: 0,
      market_change_cents: 0,
      value_cents: 100_000,
    });
    const other = await short(moving(true));
    expect(other.net_contributions_cents).toBe(0);
    expect(other).not.toHaveProperty("net_contributions_untrusted");
  });

  it("marks net contributions untrusted when get_holdings has none", async () => {
    const { portfolio } = await ask(range, moving(false));
    expect(portfolio.net_contributions_cents).toBeNull();
    const other = await short(moving(false));
    expect(other.net_contributions_untrusted).toBe(true);
  });

  it("gives gain only where cost is known", async () => {
    const data = await ask();
    const bare = data.holdings.filter((h: any) => h.cost_basis_cents === null);
    expect(bare.length).toBeGreaterThan(0);
    expect(bare.every((h: any) => h.gain_cents === null && h.gain_pct === null)).toBe(true);
    expect(data.holdings.some((h: any) => h.gain_pct !== null)).toBe(true);
  });

  it("totals one account when asked for one", async () => {
    const [one] = invested;
    const data = await ask({ ...range, account: one?.id });
    expect(data.accounts.map((a: any) => a.account_id)).toEqual([one?.id]);
    expect(data.portfolio.value_cents).toBe(data.accounts[0].value_cents);
    expect(data.portfolio.twr_pct).toBe(data.accounts[0].twr_pct);
    expect(data.holdings.every((h: any) => h.account_id === one?.id)).toBe(true);
  });

  it.each(["checking", "nothing"])("refuses the account %s", async (account) => {
    const data = await ask({ ...range, account });
    expect(data).toMatchObject({ error: { code: "invalid_input" } });
    expect(JSON.stringify(data)).toContain(account);
  });

  it("refuses a range over five years", async () => {
    const data = await ask({ from: "2020-01-01", to: DEMO_TODAY });
    expect(data).toMatchObject({ error: { code: "invalid_input" } });
  });

  it("says nothing about deposits until they have been read", async () => {
    const data = await ask(range, current({ unread: true }));
    expect(data.portfolio).toMatchObject({
      net_contributions_cents: null,
      market_change_cents: null,
      twr_pct: null,
    });
  });

  it("drops the change figures of an account out of date, and of the total", async () => {
    const [old, fresh] = invested;
    const data = await ask(range, current({ old: old?.id ?? "" }));
    const row = (id?: string) => data.accounts.find((a: any) => a.account_id === id);
    expect(row(old?.id)).toMatchObject({ market_change_cents: null, twr_pct: null });
    expect(row(fresh?.id).market_change_cents).not.toBeNull();
    expect(data.portfolio).toMatchObject({ market_change_cents: null, twr_pct: null });
  });

  it("pages the holdings and repeats the totals", async () => {
    const whole = await ask();
    const first = await ask({ ...range, limit: 2 });
    const second = await ask({ ...range, limit: 2, cursor: first.next_cursor });
    expect([...first.holdings, ...second.holdings]).toEqual(whole.holdings.slice(0, 4));
    expect(second.accounts).toEqual(whole.accounts);
  });

  it("gives no total return over days before deposits are known, as for one account", async () => {
    const late = fakeLedger({
      snapshot: {
        ...demo,
        accounts: demo.accounts.map((a) => ({
          ...a,
          ...read,
          depositsKnownSince: "2026-10-01",
          updatedAt: NOW,
        })),
      },
    });
    const all = await ask(range, late);
    expect(all.accounts[0].twr_pct).not.toBeNull();
    expect(all.portfolio.twr_pct).toBeNull();
  });

  it("gives the same total return with or without naming the only account", async () => {
    const [one] = invested;
    const only = {
      ...current(),
      accounts: async () => [{ ...one, ...read, updatedAt: NOW }] as never,
      investmentFlows: async () => [],
    };
    const all = await ask(range, only);
    const named = await ask({ ...range, account: one?.id }, only);
    expect(all.portfolio.twr_pct).not.toBeNull();
    expect(all.portfolio.twr_pct).toBe(named.portfolio.twr_pct);
  });

  it("gives the quantity held, however small", async () => {
    const [one] = invested;
    const tiny = {
      accountId: one?.id ?? "",
      symbol: "BTC",
      quantity: 0.00004,
      valueCents: 300,
      costBasisCents: null,
    };
    const accounts = demo.accounts.map((a) => ({ ...a, ...read, updatedAt: NOW }));
    const ledger = fakeLedger({ snapshot: { ...demo, accounts, holdings: [tiny] } });
    const data = await ask(range, ledger);
    expect(data.holdings.map((h: any) => h.quantity)).toEqual([0.00004]);
  });
});

describe("a cash position", () => {
  const id = invested[0]?.id ?? "";
  const held = (symbol: string, valueCents: number) => ({
    accountId: id,
    symbol,
    quantity: 1,
    valueCents,
    costBasisCents: valueCents,
  });
  const ledger = () =>
    fakeLedger({
      snapshot: {
        ...demo,
        accounts: demo.accounts.map((a) =>
          a.id === id ? { ...a, ...read, balanceCents: 500_000, updatedAt: NOW } : a,
        ),
        holdings: [held("VTI", 400_000), held("CUR:USD", 100_000)],
      },
    });

  it("is cash in get_holdings and not a holding in either tool", async () => {
    const full = await ask(range, ledger());
    expect(full.holdings.map((h: any) => h.symbol)).toEqual(["VTI"]);
    expect(full.accounts.find((a: any) => a.account_id === id).cash_cents).toBe(100_000);
    const short = await call(getInvestments, range, readContext({}, { ledger: ledger() }));
    expect((short.data as any).holdings.map((h: any) => h.symbol)).toEqual(["VTI"]);
  });

  it("is still reported when the holdings are older than the balance", async () => {
    const base = await ledger().snapshot(FROM, DEMO_TODAY);
    const missed = fakeLedger({
      snapshot: {
        ...base,
        accounts: base.accounts.map((a) =>
          a.id === id ? { ...a, holdingsMissed: "failed" as const, holdingsReadOn: FROM } : a,
        ),
      },
    });
    const full = await ask(range, missed);
    expect(full.accounts.find((a: any) => a.account_id === id).cash_cents).toBe(100_000);
  });
});
