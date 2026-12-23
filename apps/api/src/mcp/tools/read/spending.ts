import {
  type BreakdownSlice,
  breakdownView,
  calendarView,
  daysBetween,
  historyStart,
  invalidInput,
  monthEnd,
  monthOf,
  pageLimit,
  paginate,
  readCursor,
  type Snapshot,
  arg as s,
  usualByCategory,
  usualTotals,
  yearView,
} from "@finances/core";
import type { ToolContext } from "../../contract.ts";
import { historyFrom, loadSnapshot } from "./load.ts";
import { categoryPage, categoryPageOf, merchantPage, merchantPageOf } from "./pages.ts";
import { CURRENCY, FORMAT, PAGING, pageOf, readTool } from "./tool.ts";

const MAX_DAYS = 731;

const periodOf = ({ month, from, to }: { month?: string; from?: string; to?: string }) => {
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
  days: s.arr(s.obj({ date: s.date(), spent_cents: s.cents(), future_bill_cents: s.cents() })),
});

const EXACT = { whole: false };

const yearSection = s.obj({
  total_cents: s.cents(),
  avg_month_cents: s.cents(),
  months: s.arr(s.obj({ month: s.str(), spent_cents: s.cents() })),
  changes: s.arr(s.obj({ name: s.str(), spent_cents: s.cents(), change_cents: s.cents() })),
});

const yearSectionOf = (ctx: ToolContext, snapshot: Snapshot, year: number, month?: string) => {
  const view = yearView(snapshot, year, ctx.today, historyFrom(ctx), month, EXACT);
  return {
    total_cents: view.totalCents,
    avg_month_cents: view.avgCents,
    months: view.months.map((m) => ({ month: m.month, spent_cents: m.cents })),
    changes: view.changes.map((c) => ({
      name: c.name,
      spent_cents: c.cents,
      change_cents: c.deltaCents,
    })),
  };
};

export const getSpending = readTool({
  name: "get_spending",
  title: "Spending by category",
  description:
    "Spending by category for a month or a date range, with usual so far and drift (spent minus usual) in exact cents. With a month, adds Breakdown and calendar day totals.",
  input: s.obj({
    month: s.describe(s.opt(s.month()), "A month like 2030-12. Give this, or from and to."),
    from: s.describe(s.opt(s.date()), "First day of a range at most two years long."),
    to: s.opt(s.date()),
    category: s.describe(s.opt(s.str()), "Add this category's page for the month"),
    merchant: s.describe(s.opt(s.str()), "Add this merchant's page, as of today"),
    year: s.describe(s.opt(s.int(2000)), "Add that year's flexible spending"),
    ...PAGING,
    response_format: FORMAT,
  }),
  output: s.obj({
    currency: s.str(),
    from: s.str(),
    to: s.str(),
    total_cents: s.cents(),
    usual_total_cents: s.cents(),
    breakdown: s.opt(breakdown),
    calendar: s.opt(calendar),
    year_view: s.opt(yearSection),
    category_page: s.opt(categoryPage),
    merchant_page: s.opt(merchantPage),
    ...pageOf(row),
  }),
  async run(input, ctx) {
    const { category, merchant, year } = input;
    const paged = category !== undefined || merchant !== undefined || year !== undefined;
    const bare = input.month === undefined && input.from === undefined && input.to === undefined;
    const asked = paged && bare ? { month: monthOf(ctx.today) } : input;
    const { from, to } = periodOf(asked);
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
    // The usual for `from` is made of the months before it, so those load too.
    const snapshot = await loadSnapshot(ctx, historyStart(from));
    const pages = paged ? await loadSnapshot(ctx) : snapshot;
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
    if (category !== undefined && !month)
      throw invalidInput("a category page is for one month", "Pass month, not from and to.", {
        month: "2030-12",
        category: "groceries",
      });
    const monthly = month
      ? {
          breakdown: breakdownView(snapshot, `${month}-01`, monthEnd(month), EXACT),
          calendar: calendarView(snapshot, month, ctx.today, EXACT),
        }
      : null;
    return {
      ...(year === undefined ? {} : { year_view: yearSectionOf(ctx, pages, year, input.month) }),
      currency: CURRENCY,
      from,
      to,
      total_cents: monthly ? monthly.breakdown.totalCents : totals.spentCents,
      usual_total_cents: totals.usualCents,
      ...(monthly
        ? {
            breakdown: {
              total_cents: monthly.breakdown.totalCents,
              slices: monthly.breakdown.slices.map((x) => ({
                ...sliceOf(x),
                ...(x.inside ? { inside: x.inside.map(sliceOf) } : {}),
              })),
            },
            calendar: {
              total_cents: monthly.calendar.totalCents,
              future_bill_cents: monthly.calendar.futureBillCents,
              days: monthly.calendar.days
                .filter((d) => d.inMonth)
                .map((d) => ({
                  date: d.date,
                  spent_cents: d.spentCents,
                  future_bill_cents: d.futureBillCents,
                })),
            },
          }
        : {}),
      ...(category !== undefined && month
        ? { category_page: categoryPageOf(ctx, pages, category, month) }
        : {}),
      ...(merchant === undefined ? {} : { merchant_page: merchantPageOf(ctx, pages, merchant) }),
      ...paginate(rows, { limit, offset, query }),
    };
  },
});
