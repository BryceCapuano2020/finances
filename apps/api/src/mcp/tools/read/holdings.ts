import {
  accountCheckAt,
  holdingRows,
  type IsoDate,
  invalidInput,
  investmentPerformance,
  onlyAccount,
  pageLimit,
  paginate,
  portfolioReturns,
  type ReturnFigures,
  readCursor,
  arg as s,
  shownReturns,
  staleAccounts,
} from "@finances/core";
import { investmentInput } from "../../../db/investment-input.ts";
import { bankChecks } from "./banks.ts";
import { investmentRange, percent, screenShowsReturns } from "./investments.ts";
import { loadReference } from "./load.ts";
import { CURRENCY, PAGING, readTool, YEAR_RANGE } from "./tool.ts";

const figures = {
  value_cents: s.nullable(s.cents()),
  start_value_cents: s.nullable(s.cents()),
  net_contributions_cents: s.nullable(s.cents()),
  market_change_cents: s.nullable(s.cents()),
  twr_pct: s.nullable(s.num()),
  as_of: s.str(),
};

const EARLY = {
  startValueCents: null,
  netContributionsCents: null,
  marketChangeCents: null,
};

const shared = (r: ReturnFigures & { asOf: IsoDate }) => ({
  as_of: r.asOf,
  value_cents: r.valueCents,
  start_value_cents: r.startValueCents,
  net_contributions_cents: r.netContributionsCents,
  market_change_cents: r.marketChangeCents,
});

export const getHoldings = readTool({
  name: "get_holdings",
  title: "Holdings and returns",
  description:
    "accounts, portfolio: value, start_value, net_contributions, market_change (all _cents), twr_pct, as_of; accounts add account_id, balance_cents (today), twr_annualized_pct, cash_cents, holdings_as_of, holdings_state (ok, loading, failed). Account contributions: after first balance. holdings: account_id, symbol, quantity, value_cents, cost_basis_cents, gain_cents, gain_pct, share_of_account_pct. null: unknown",
  input: s.obj({
    ...YEAR_RANGE,
    account: s.opt(s.str()),
    ...PAGING,
  }),
  output: s.obj({
    currency: s.str(),
    portfolio: s.obj(figures),
    accounts: s.arr(s.json()),
    holdings: s.arr(s.json()),
    next_cursor: s.nullable(s.str()),
  }),
  async run(input, ctx) {
    const { from, to } = investmentRange(input, ctx.today);
    const found = await investmentInput(ctx.ledger, from, to);
    const asked = input.account ? onlyAccount(found, input.account) : found;
    const { accounts } = asked;
    if (input.account && !accounts.length)
      throw invalidInput(
        `${input.account} is not an open investment account`,
        "Use an investment account id from list_accounts.",
        { account: "account-id" },
      );

    const checks = await bankChecks(ctx);
    const lastCheck = (a: (typeof accounts)[number]) => accountCheckAt(a, checks);
    const stale = new Set(staleAccounts(accounts, ctx.today, lastCheck).map((a) => a.id));
    const returns = shownReturns(portfolioReturns(asked, from, to), stale);

    const perf = investmentPerformance(found, from, to);
    const total = input.account
      ? returns.accounts[0]?.twr
      : returns.depositsKnown && stale.size === 0
        ? perf.twr
        : null;

    const visible = await screenShowsReturns(ctx.ledger, ctx.today);

    const reference = await loadReference(ctx);
    const { holdings } = reference;
    // The snapshot accounts say how old their holdings are.
    const dated = new Map(reference.accounts.map((a) => [a.id, a]));
    // Holdings from a bank keep the day they were read, which may be older than the balance.
    const heldOn = new Map(
      accounts.map((a) => {
        const { holdingsReadOn, holdingsMissed } = dated.get(a.id) ?? {};
        return [a.id, holdingsReadOn ?? (holdingsMissed ? null : a.updatedAt.slice(0, 10))];
      }),
    );
    const rows = accounts.map((a) => ({
      id: a.id,
      rows: holdingRows(
        holdings.filter((h) => h.accountId === a.id),
        dated.get(a.id)?.holdingsMissed ? null : a.balanceMissing ? 0 : a.balanceCents,
      ),
      missed: dated.get(a.id)?.holdingsMissed,
    }));
    const noBalance = new Set(accounts.filter((a) => a.balanceMissing).map((a) => a.id));
    const listed = rows.flatMap(({ id, rows }) =>
      rows.flatMap((r) =>
        r.symbol === null
          ? []
          : [
              {
                account_id: id,
                symbol: r.symbol,
                quantity:
                  holdings.find((h) => h.accountId === id && h.symbol === r.symbol)?.quantity ??
                  null,
                value_cents: r.valueCents,
                cost_basis_cents: r.costBasisCents,
                gain_cents: r.gainCents,
                gain_pct: r.gainRatio === null ? null : percent(r.gainRatio),
                share_of_account_pct: r.sharePercent,
              },
            ],
      ),
    );

    // Cash is what the balance leaves over, so an unknown holding value leaves it unknown too.
    const cashOf = (id: string) => {
      const found = rows.find((x) => x.id === id);
      const own = found?.rows ?? [];
      const cash = own.find((x) => x.symbol === null);
      if (cash) return cash.valueCents;
      return found?.missed || own.some((x) => x.valueCents === null) ? null : 0;
    };

    const query = JSON.stringify({ from, to, account: input.account });
    const offset = readCursor(input.cursor, query);
    const limit = pageLimit(input.limit);
    const page = paginate(listed.slice(offset, offset + limit + 1), { limit, offset, query });
    return {
      currency: CURRENCY,
      portfolio: {
        ...shared({ ...returns.portfolio, ...(visible ? {} : EARLY) }),
        twr_pct: visible && total ? percent(total.total) : null,
      },
      accounts: returns.portfolio.accounts.map((row) => {
        const r = visible ? row : { ...row, ...EARLY, twr: null };
        return {
          account_id: r.accountId,
          balance_cents: r.balanceCents,
          ...shared(r),
          twr_pct: r.twr ? percent(r.twr.total) : null,
          twr_annualized_pct:
            r.twr?.annualized === null || !r.twr ? null : percent(r.twr.annualized),
          holdings_as_of: heldOn.get(r.accountId) ?? null,
          holdings_state: dated.get(r.accountId)?.holdingsMissed ?? "ok",
          cash_cents: noBalance.has(r.accountId) ? null : cashOf(r.accountId),
        };
      }),
      holdings: page.rows,
      next_cursor: page.next_cursor,
    };
  },
});
