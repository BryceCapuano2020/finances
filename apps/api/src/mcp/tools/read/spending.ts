import {
  type BreakdownSlice,
  breakdownView,
  calendarView,
  daysBetween,
  invalidInput,
  monthEnd,
  pageLimit,
  paginate,
  readCursor,
  arg as s,
  usualByCategory,
} from "@finances/core";
import { loadSnapshot } from "./load.ts";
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

export const getSpending = readTool({
  name: "get_spending",
  title: "Spending by category",
  description:
    "Spending by category for a month or a date range, with each category's usual so far and drift (spent minus usual) in cents. With a month, also the month's Breakdown and calendar day totals, in exact cents from the same views as the Spending screen.",
  input: s.obj({
    month: s.describe(s.opt(s.month()), "A month like 2030-12. Give this, or from and to."),
    from: s.describe(s.opt(s.date()), "First day of a range at most two years long."),
    to: s.opt(s.date()),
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
    ...pageOf(row),
  }),
  async run(input, ctx) {
    const { from, to } = periodOf(input);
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
    const snapshot = await loadSnapshot(ctx, from);
    const names = new Map(snapshot.categories.map((c) => [c.id, c]));
    const figures = usualByCategory(snapshot, from, to, ctx.today).filter(
      (f) => f.spentCents !== 0 || f.usualCents !== null,
    );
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
    const month = input.month;
    const monthly = month
      ? {
          breakdown: breakdownView(snapshot, `${month}-01`, monthEnd(month), EXACT),
          calendar: calendarView(snapshot, month, ctx.today, EXACT),
        }
      : null;
    return {
      currency: CURRENCY,
      from,
      to,
      total_cents: monthly
        ? monthly.breakdown.totalCents
        : figures.reduce((sum, f) => sum + f.spentCents, 0),
      usual_total_cents: figures.reduce((sum, f) => sum + (f.usualCents ?? 0), 0),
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
      ...paginate(rows, { limit, offset, query }),
    };
  },
});
