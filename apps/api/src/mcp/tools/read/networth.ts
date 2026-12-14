import {
  accountDisplayName,
  alignEnd,
  daysBetween,
  groupAccounts,
  headlineFigures,
  invalidInput,
  pageLimit,
  paginate,
  readCursor,
  arg as s,
} from "@finances/core";
import { historyFrom, loadSnapshot, openAccounts } from "./load.ts";
import { CURRENCY, FORMAT, PAGING, readTool } from "./tool.ts";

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
    "The net worth series and totals by account type. Hidden and closed accounts are left out, as on the Wealth screen. The last point equals the net worth the app shows. interval month (default) keeps the last point of each month.",
  input: s.obj({
    from: s.date(),
    to: s.date(),
    interval: s.opt(s.oneOf(["day", "month"])),
    ...PAGING,
    response_format: FORMAT,
  }),
  output: s.obj({
    currency: s.str(),
    series: s.arr(s.obj({ date: s.date(), net_worth_cents: s.cents() })),
    next_cursor: s.nullable(s.str()),
    groups: s.arr(group),
  }),
  async run(input, ctx) {
    if (input.from > input.to)
      throw invalidInput("from is after to", "Pass from on or before to.", {
        from: "2030-01-01",
        to: "2030-12-31",
      });
    const interval = input.interval ?? "month";
    if (interval === "day" && daysBetween(input.from, input.to) > MAX_DAY_RANGE)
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
    const history =
      ctx.connection.accountIds === "all" ? await ctx.ledger.netWorth(input.from, input.to) : [];
    const points = history.map((p) => ({
      date: p.date,
      cents: p.assetsCents + p.liabilitiesCents,
    }));
    const aligned =
      points.length > 0 ? alignEnd(points, current) : [{ date: ctx.today, cents: current }];
    const kept =
      interval === "day"
        ? aligned
        : aligned.filter(
            (p, i) =>
              i === aligned.length - 1 || aligned[i + 1]?.date.slice(0, 7) !== p.date.slice(0, 7),
          );
    const query = JSON.stringify({ from: input.from, to: input.to, interval });
    const offset = readCursor(input.cursor, query);
    const limit = pageLimit(input.limit, 100);
    const page = paginate(
      kept
        .slice(offset, offset + limit + 1)
        .map((p) => ({ date: p.date, net_worth_cents: p.cents })),
      { limit, offset, query },
    );
    const detailed = input.response_format === "detailed";
    return {
      currency: CURRENCY,
      series: page.rows,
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
