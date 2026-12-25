import {
  accountCheckAt,
  accountDisplayName,
  alignBands,
  daysBetween,
  groupAccounts,
  headlineFigures,
  invalidInput,
  netWorthView,
  openBandPoint,
  pageLimit,
  paginate,
  rangeSeries,
  rangeStart,
  readCursor,
  arg as s,
  splitStart,
} from "@finances/core";
import type { ToolContext } from "../../contract.ts";
import { bankChecks } from "./banks.ts";
import { historyFrom, loadSnapshot, openAccounts } from "./load.ts";
import { CURRENCY, FORMAT, PAGING, readTool, YEAR_RANGE, yearRange } from "./tool.ts";

export const MAX_DAY_RANGE = 366;
const FIRST_DAY = "1970-01-01";
const RANGES = ["1M", "3M", "6M", "YTD", "1Y", "ALL"] as const;
const TYPES = ["cash", "investment", "other", "credit", "loan"] as const;

export const monthEnds = <T extends { date: string }>(rows: T[]) =>
  rows.filter((r, i) => r.date.slice(0, 7) !== rows[i + 1]?.date.slice(0, 7));

const balanceHistory = async (ctx: ToolContext, account: string, from: string, to: string) => {
  const known = (await ctx.ledger.accounts()).some((a) => a.id === account);
  if (!known || !ctx.allows(account))
    throw invalidInput("No account with that id", "Use an id from list_accounts.", {
      account: "manual:checking",
    });
  return (await ctx.ledger.accountBalances()).filter(
    (b) => b.accountId === account && b.date >= from && b.date <= to,
  );
};

const group = s.obj({
  group: s.oneOf(TYPES),
  total_cents: s.nullable(s.cents()),
  accounts: s.opt(
    s.arr(s.obj({ id: s.str(), name: s.str(), balance_cents: s.nullable(s.cents()) })),
  ),
});

const rangeView = async (ctx: ToolContext, range: (typeof RANGES)[number]) => {
  if (ctx.connection.accountIds !== "all") return null;
  const checks = await bankChecks(ctx);
  const { accounts } = await loadSnapshot(ctx);
  const { netWorthBackfill: backfill } = await ctx.ledger.preferences();
  return netWorthView(
    await ctx.ledger.netWorth(FIRST_DAY, ctx.today, { backfill, perAccount: true }),
    accounts,
    ctx.today,
    range,
    { whole: false, lastCheck: (a) => accountCheckAt(a, checks) },
  );
};

export const getNetWorth = readTool({
  name: "get_net_worth",
  title: "Net worth over time",
  description:
    "Net worth series and totals by account type, as Wealth shows. null: not known. Hidden, closed accounts left out. No series_bands before per-account history. interval month (default) keeps month-end points. For a change, pass range and read change; never subtract points.",
  input: s.obj({
    ...YEAR_RANGE,
    range: s.describe(s.opt(s.oneOf(RANGES)), "Replaces from and to and adds change"),
    interval: s.opt(s.oneOf(["day", "month"])),
    account: s.describe(s.opt(s.str()), "Also give this account's balances"),
    ...PAGING,
    response_format: FORMAT,
  }),
  output: s.obj({
    currency: s.str(),
    series: s.arr(s.obj({ date: s.date(), net_worth_cents: s.cents() })),
    series_bands: s.opt(
      s.arr(
        s.obj({
          date: s.date(),
          cash_cents: s.cents(),
          investments_cents: s.cents(),
          other_cents: s.cents(),
          debt_cents: s.cents(),
        }),
      ),
    ),
    next_cursor: s.nullable(s.str()),
    groups: s.arr(group),
    account_history: s.opt(s.arr(s.obj({ date: s.date(), balance_cents: s.cents() }))),
    change: s.opt(
      s.obj({
        start_date: s.date(),
        start_cents: s.cents(),
        current_cents: s.cents(),
        change_cents: s.cents(),
        left_out: s.nullable(s.str()),
      }),
    ),
  }),
  async run(input, ctx) {
    const view = input.range ? await rangeView(ctx, input.range) : null;
    const { from, to } = view
      ? { from: view.series[0]?.date ?? ctx.today, to: ctx.today }
      : yearRange(input, ctx.today);
    if (from > to)
      throw invalidInput("from is after to", "Pass from on or before to.", {
        from: "2030-01-01",
        to: "2030-12-31",
      });
    const interval = input.interval ?? "month";
    const asked = input.account ? input.range : undefined;
    const balancesFrom = asked ? (rangeStart(asked, ctx.today) ?? FIRST_DAY) : from;
    const balancesTo = asked ? ctx.today : to;
    const days = input.account ? daysBetween(balancesFrom, balancesTo) : 0;
    if (interval === "day" && Math.max(daysBetween(from, to), days) > MAX_DAY_RANGE)
      throw invalidInput(
        "day points are limited to one year",
        "Use interval month, or a shorter range.",
        {
          from: "2030-01-01",
          to: "2030-12-31",
          interval: "day",
        },
      );
    const balances = input.account
      ? await balanceHistory(ctx, input.account, balancesFrom, balancesTo)
      : undefined;
    const snapshot = await loadSnapshot(ctx);
    const open = openAccounts(snapshot.accounts);
    const current = headlineFigures(snapshot, ctx.today, historyFrom(ctx)).netWorthCents;
    const { netWorthBackfill: backfill } = await ctx.ledger.preferences();
    const history =
      ctx.connection.accountIds === "all" ? await ctx.ledger.netWorth(from, to, { backfill }) : [];
    const points = history.map((p) => ({
      date: p.date,
      cents: p.assetsCents + p.liabilitiesCents,
    }));
    const aligned = rangeSeries(points, to, ctx.today, current);
    const bands = to < ctx.today ? history : alignBands(history, open);
    const bandRows = bands.length > 0 ? bands : [openBandPoint(open, ctx.today)];
    const splitFrom = splitStart(snapshot.accounts);
    const rows = aligned.map((p, i) => {
      const band = bandRows[i];
      return { p, band: band && band.date >= splitFrom ? band : undefined };
    });
    const kept = interval === "day" ? rows : monthEnds(rows.map((r) => ({ ...r, date: r.p.date })));
    const query = JSON.stringify({ from, to, interval });
    const offset = readCursor(input.cursor, query);
    const limit = pageLimit(input.limit, 100);
    const page = paginate(kept.slice(offset, offset + limit + 1), { limit, offset, query });
    const detailed = input.response_format === "detailed";
    return {
      ...(view
        ? {
            change: {
              start_date: view.startDate,
              start_cents: view.startCents,
              current_cents: view.currentCents,
              change_cents: view.changeCents,
              left_out: view.leftOut,
            },
          }
        : {}),
      ...(balances
        ? {
            account_history: (interval === "day" ? balances : monthEnds(balances)).map((b) => ({
              date: b.date,
              balance_cents: b.balanceCents,
            })),
          }
        : {}),
      currency: CURRENCY,
      series: page.rows.map(({ p }) => ({ date: p.date, net_worth_cents: p.cents })),
      series_bands: page.rows.flatMap(({ p, band }) =>
        band
          ? [
              {
                date: p.date,
                cash_cents: band.cashCents,
                investments_cents: band.investmentsCents,
                other_cents: band.otherCents,
                debt_cents: band.liabilitiesCents,
              },
            ]
          : [],
      ),
      next_cursor: page.next_cursor,
      groups: TYPES.flatMap((type) => {
        const ofType = open.filter((a) => a.type === type);
        if (ofType.length === 0) return [];
        const grouped = groupAccounts(ofType);
        return [
          {
            group: type,
            total_cents: ofType.every((a) => a.balanceMissing === "never")
              ? null
              : ofType.reduce((sum, a) => sum + a.balanceCents, 0),
            ...(detailed
              ? {
                  accounts: [...grouped.assets, ...grouped.debts].map((a) => ({
                    id: a.id,
                    name: accountDisplayName(a),
                    balance_cents: a.balanceMissing === "never" ? null : a.balanceCents,
                  })),
                }
              : {}),
          },
        ];
      }),
    };
  },
});
