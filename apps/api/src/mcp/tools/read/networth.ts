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
  readCursor,
  arg as s,
} from "@finances/core";
import type { ToolContext } from "../../contract.ts";
import { bankChecks } from "./banks.ts";
import { historyFrom, loadSnapshot, openAccounts } from "./load.ts";
import { CURRENCY, FORMAT, PAGING, readTool, YEAR_RANGE, yearRange } from "./tool.ts";

const MAX_DAY_RANGE = 366;
const FIRST_DAY = "1970-01-01";
const RANGES = ["1M", "3M", "6M", "YTD", "1Y", "ALL"] as const;
const TYPES = ["cash", "investment", "other", "credit", "loan"] as const;

const group = s.obj({
  group: s.oneOf(TYPES),
  total_cents: s.cents(),
  accounts: s.opt(s.arr(s.obj({ id: s.str(), name: s.str(), balance_cents: s.cents() }))),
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
    "Net worth series and totals by account type, as the Wealth screen shows. Hidden and closed accounts are left out. interval month (default) keeps each month's last point. For a change in net worth, pass range and read change; do not subtract points.",
  input: s.obj({
    ...YEAR_RANGE,
    range: s.describe(s.opt(s.oneOf(RANGES)), "Replaces from and to and adds change"),
    interval: s.opt(s.oneOf(["day", "month"])),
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
    if (interval === "day" && daysBetween(from, to) > MAX_DAY_RANGE)
      throw invalidInput(
        "day points are limited to one year",
        "Use interval month, or a shorter range.",
        {
          from: "2030-01-01",
          to: "2030-12-31",
          interval: "day",
        },
      );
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
    const rows = aligned.map((p, i) => ({ p, band: bandRows[i] }));
    const kept =
      interval === "day"
        ? rows
        : rows.filter(
            (r, i) =>
              i === rows.length - 1 || rows[i + 1]?.p.date.slice(0, 7) !== r.p.date.slice(0, 7),
          );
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
            total_cents: ofType.reduce((sum, a) => sum + a.balanceCents, 0),
            ...(detailed
              ? {
                  accounts: [...grouped.assets, ...grouped.debts].map((a) => ({
                    id: a.id,
                    name: accountDisplayName(a),
                    balance_cents: a.balanceCents,
                  })),
                }
              : {}),
          },
        ];
      }),
    };
  },
});
