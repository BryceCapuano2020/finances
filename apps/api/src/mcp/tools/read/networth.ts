import {
  accountDisplayName,
  alignBands,
  daysBetween,
  groupAccounts,
  headlineFigures,
  invalidInput,
  openBandPoint,
  pageLimit,
  paginate,
  rangeSeries,
  readCursor,
  arg as s,
} from "@finances/core";
import { historyFrom, loadSnapshot, openAccounts } from "./load.ts";
import { CURRENCY, FORMAT, PAGING, readTool, YEAR_RANGE, yearRange } from "./tool.ts";

const MAX_DAY_RANGE = 366;
const TYPES = ["cash", "investment", "other", "credit", "loan"] as const;

const group = s.obj({
  group: s.oneOf(TYPES),
  total_cents: s.cents(),
  accounts: s.opt(s.arr(s.obj({ id: s.str(), name: s.str(), balance_cents: s.cents() }))),
});

export const getNetWorth = readTool({
  name: "get_net_worth",
  title: "Net worth over time",
  description:
    "Net worth series and totals by account type, as the Wealth screen shows. Hidden and closed accounts are left out. interval month (default) keeps each month's last point.",
  input: s.obj({
    ...YEAR_RANGE,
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
  }),
  async run(input, ctx) {
    const { from, to } = yearRange(input, ctx.today);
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
    // Backfilled, as the Wealth screen shows it by default, so linking an account is not a gain.
    const history =
      ctx.connection.accountIds === "all"
        ? await ctx.ledger.netWorth(from, to, { backfill: true })
        : [];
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
