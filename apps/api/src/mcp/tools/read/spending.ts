import {
  type BreakdownSlice,
  breakdownView,
  calendarView,
  daysBetween,
  hasSpendHistory,
  invalidInput,
  monthEnd,
  monthOf,
  NORMAL_MONTHS,
  netCents,
  otherByDay,
  pageLimit,
  paginate,
  periodLimits,
  periodOf,
  readCursor,
  type Snapshot,
  arg as s,
  splitTransfers,
  usualByCategory,
  usualTotals,
  yearView,
} from "@finances/core";
import type { ToolContext } from "../../contract.ts";
import { historyFrom, loadHistory, loadSnapshot } from "./load.ts";
import { COMPARE_TO, PACE_KINDS, pace, paceOf } from "./pace.ts";
import {
  categoryPage,
  categoryPageOf,
  merchantPage,
  merchantPageOf,
  personPage,
  personPageOf,
} from "./pages.ts";
import { CURRENCY, FORMAT, PAGING, pageOf, readTool } from "./tool.ts";

const MAX_DAYS = 731;

const askedRange = ({ month, from, to }: { month?: string; from?: string; to?: string }) => {
  if (month !== undefined && from === undefined && to === undefined)
    return { from: `${month}-01`, to: monthEnd(month) };
  if (month === undefined && from !== undefined && to !== undefined) return { from, to };
  throw invalidInput("give either month, or both from and to", "Pass month, or from and to.", {
    month: "2030-12",
  });
};

const row = s.obj({
  category_id: s.str(),
  name: s.str(),
  spent_cents: s.cents(),
  usual_cents: s.nullable(s.cents()),
  drift_cents: s.nullable(s.cents()),
  group: s.opt(s.str()),
  tone: s.opt(s.nullable(s.oneOf(["over", "under"]))),
});

const slice = s.obj({
  category_id: s.nullable(s.str()),
  name: s.str(),
  spent_cents: s.cents(),
});

const breakdown = s.obj({
  total_cents: s.cents(),
  slices: s.arr(s.obj({ ...slice.fields, inside: s.opt(s.arr(slice)) })),
});

const sliceOf = (x: BreakdownSlice) => ({
  category_id: x.categoryId,
  name: x.name,
  spent_cents: x.cents,
});

const calendar = s.obj({
  total_cents: s.cents(),
  future_bill_cents: s.cents(),
  days: s.arr(
    s.obj({
      date: s.date(),
      spent_cents: s.cents(),
      future_bill_cents: s.cents(),
      transfer_count: s.opt(s.int(1)),
      transfer_net_cents: s.opt(s.cents()),
    }),
  ),
});

const EXACT = { whole: false };

const transfersByDay = (snapshot: Snapshot, month: string) => {
  const kinds = new Map(snapshot.categories.map((c) => [c.id, c.kind]));
  return new Map(
    [...otherByDay(snapshot, month)].flatMap(([date, rows]) => {
      const { transfers } = splitTransfers(rows, kinds);
      const found = { transfer_count: transfers.length, transfer_net_cents: netCents(transfers) };
      return transfers.length ? [[date, found] as const] : [];
    }),
  );
};

const yearSection = s.obj({
  total_cents: s.cents(),
  avg_month_cents: s.describe(s.nullable(s.cents()), "Null means not known"),
  months: s.arr(s.obj({ month: s.str(), spent_cents: s.cents() })),
  changes: s.arr(s.obj({ name: s.str(), spent_cents: s.cents(), change_cents: s.cents() })),
});

const yearSectionOf = (
  ctx: ToolContext,
  app: Snapshot,
  history: Snapshot,
  year: number,
  month?: string,
) => {
  const last = month ? monthEnd(month) : `${year}-12-31`;
  const onApp = last >= periodLimits(app, ctx.today).first;
  const since = onApp ? historyFrom(ctx) : undefined;
  const view = yearView(onApp ? app : history, year, ctx.today, since, month, EXACT);
  return {
    total_cents: view.totalCents,
    avg_month_cents: view.avgKnown ? view.avgCents : null,
    months: view.months.map((m) => ({ month: m.month, spent_cents: m.cents })),
    changes: view.changes.map((c) => ({
      name: c.name,
      spent_cents: c.cents,
      change_cents: c.deltaCents,
    })),
  };
};

const isScreenPeriod = (from: string, to: string) =>
  PACE_KINDS.some((kind) => {
    const period = periodOf(kind, from);
    return period.start === from && period.end === to;
  });

const breakdownFor = async (ctx: ToolContext, history: Snapshot, from: string, to: string) => {
  const app = await loadSnapshot(ctx);
  const { first } = periodLimits(app, ctx.today);
  const view = breakdownView(to >= first ? app : history, from, to, EXACT);
  return {
    total_cents: view.totalCents,
    slices: view.slices.map((x) => ({
      ...sliceOf(x),
      ...(x.inside ? { inside: x.inside.map(sliceOf) } : {}),
    })),
  };
};

export const getSpending = readTool({
  name: "get_spending",
  title: "Spending by category",
  description:
    "Spending by category for a month or a date range, with usual so far and drift (spent minus usual) in exact cents. A day, week, month or year adds its Breakdown, and a month its calendar day totals.",
  input: s.obj({
    month: s.describe(s.opt(s.month()), "A month like 2030-12. Give this, or from and to."),
    from: s.describe(s.opt(s.date()), "First day of a range at most two years long."),
    to: s.opt(s.date()),
    category: s.describe(s.opt(s.str()), "Add this category's page for the month"),
    merchant: s.describe(s.opt(s.str()), "Add this merchant's page, as of today"),
    person: s.describe(s.opt(s.str()), "Add money in and out with this person, the last 12 months"),
    year: s.describe(s.opt(s.int(2000)), "Add that year's flexible spending"),
    pace: s.describe(s.opt(s.oneOf(PACE_KINDS)), "Add the Overview pace chart for one period"),
    date: s.describe(s.opt(s.date()), "A day in the pace period. Defaults to today"),
    compare: s.opt(s.oneOf(COMPARE_TO)),
    ...PAGING,
    response_format: FORMAT,
  }),
  output: s.obj({
    currency: s.str(),
    from: s.str(),
    to: s.str(),
    total_cents: s.cents(),
    usual_total_cents: s.describe(s.nullable(s.cents()), "Null means not known"),
    breakdown: s.opt(breakdown),
    calendar: s.opt(calendar),
    year_view: s.opt(yearSection),
    category_page: s.opt(categoryPage),
    merchant_page: s.opt(merchantPage),
    person_page: s.opt(personPage),
    pace: s.opt(pace),
    ...pageOf(row),
  }),
  async run(input, ctx) {
    const { category, merchant, person, year } = input;
    const paged = [category, merchant, person, year, input.pace].some((v) => v !== undefined);
    const bare = input.month === undefined && input.from === undefined && input.to === undefined;
    const asked = paged && bare ? { month: monthOf(ctx.today) } : input;
    const { from, to } = askedRange(asked);
    if (from > to)
      throw invalidInput("from is after to", "Pass from on or before to.", {
        from: "2030-01-01",
        to: "2030-01-31",
      });
    if (daysBetween(from, to) > MAX_DAYS)
      throw invalidInput("the range is longer than two years", "Ask for a shorter range.", {
        from: "2030-01-01",
        to: "2030-12-31",
      });
    const snapshot = await loadHistory(ctx);
    const recent = [merchant, input.pace, year].every((v) => v === undefined)
      ? snapshot
      : await loadSnapshot(ctx);
    const names = new Map(snapshot.categories.map((c) => [c.id, c]));
    const figures = usualByCategory(snapshot, from, to, ctx.today).filter(
      (f) => f.spentCents !== 0 || f.usualCents !== null,
    );
    const totals = usualTotals(figures);
    const query = JSON.stringify({ from, to });
    const offset = readCursor(input.cursor, query);
    const limit = pageLimit(input.limit);
    const detailed = input.response_format === "detailed";
    const rows = figures.slice(offset, offset + limit + 1).map((f) => ({
      category_id: f.categoryId,
      name: names.get(f.categoryId)?.name ?? f.categoryId,
      spent_cents: f.spentCents,
      usual_cents: f.usualCents,
      drift_cents: f.driftCents,
      ...(detailed ? { group: names.get(f.categoryId)?.group ?? f.categoryId, tone: f.tone } : {}),
    }));
    const month = asked.month;
    const transfers = month ? transfersByDay(snapshot, month) : new Map();
    const chart = input.pace
      ? await paceOf(ctx, recent, snapshot, input.pace, input.date ?? ctx.today, input.compare)
      : null;
    if (category !== undefined && !month)
      throw invalidInput("a category page is for one month", "Pass month, not from and to.", {
        month: "2030-12",
        category: "groceries",
      });
    const monthly = month
      ? {
          calendar: calendarView(snapshot, month, ctx.today, EXACT),
        }
      : null;
    const shares = isScreenPeriod(from, to) ? await breakdownFor(ctx, snapshot, from, to) : null;
    return {
      ...(shares ? { breakdown: shares } : {}),
      ...(year === undefined
        ? {}
        : { year_view: yearSectionOf(ctx, recent, snapshot, year, input.month) }),
      ...(chart ? { pace: chart } : {}),
      currency: CURRENCY,
      from,
      to,
      total_cents: month && shares ? shares.total_cents : totals.spentCents,
      usual_total_cents:
        figures.some((f) => f.usualCents !== null) ||
        hasSpendHistory(snapshot, monthOf(from), NORMAL_MONTHS)
          ? totals.usualCents
          : null,
      ...(monthly
        ? {
            calendar: {
              total_cents: monthly.calendar.totalCents,
              future_bill_cents: monthly.calendar.futureBillCents,
              days: monthly.calendar.days
                .filter((d) => d.inMonth)
                .map((d) => ({
                  date: d.date,
                  spent_cents: d.spentCents,
                  future_bill_cents: d.futureBillCents,
                  ...transfers.get(d.date),
                })),
            },
          }
        : {}),
      ...(category !== undefined && month
        ? { category_page: categoryPageOf(ctx, snapshot, category, month) }
        : {}),
      ...(merchant === undefined ? {} : { merchant_page: merchantPageOf(ctx, recent, merchant) }),
      ...(person === undefined ? {} : { person_page: personPageOf(ctx, snapshot, person) }),
      ...paginate(rows, { limit, offset, query }),
    };
  },
});
