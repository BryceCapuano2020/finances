import {
  addMonths,
  cashFlowViews,
  type FlowNodeView,
  type IsoDate,
  invalidInput,
  monthEnd,
  type PeriodKind,
  periodContains,
  periodOf,
  type Snapshot,
  arg as s,
  upcomingCategoryBills,
} from "@finances/core";
import { loadHistory } from "./load.ts";
import { CURRENCY, readTool } from "./tool.ts";

const MAX_MONTHS = 60;
const PERCENT = 100;
const EXACT = { whole: false };

const figures = {
  income_cents: s.cents(),
  spending_cents: s.cents(),
  saved_cents: s.cents(),
  savings_rate: s.nullable(s.num()),
};

const month = s.obj({ month: s.month(), ...figures, projected: s.obj(figures) });

const headlineOf = (h: {
  incomeCents: number;
  spentCents: number;
  savedCents: number;
  ratePercent: number | null;
}) => ({
  income_cents: h.incomeCents,
  spending_cents: h.spentCents,
  saved_cents: h.savedCents,
  savings_rate: h.ratePercent === null ? null : h.ratePercent / PERCENT,
});

const flowRow = s.obj({
  id: s.str(),
  label: s.str(),
  kind: s.str(),
  parent: s.opt(s.str()),
  cents: s.cents(),
  panel_cents: s.cents(),
  avg_cents: s.nullable(s.cents()),
  usual_cents: s.nullable(s.cents()),
  landed_cents: s.cents(),
  change_cents: s.nullable(s.cents()),
  share_percent: s.nullable(s.num()),
  upcoming_bills: s.opt(s.arr(s.obj({ name: s.str(), date: s.date(), amount_cents: s.cents() }))),
});

const periodView = s.obj({
  from: s.date(),
  to: s.date(),
  ...figures,
  projected: s.obj(figures),
  saved_label: s.str(),
  saved_shown_cents: s.cents(),
  expected_income_cents: s.cents(),
  rows: s.arr(flowRow),
  projected_rows: s.opt(s.arr(flowRow)),
});

const flowRowOf = (n: FlowNodeView) => ({
  id: n.id,
  label: n.label,
  kind: n.kind,
  ...(n.parent ? { parent: n.parent } : {}),
  cents: n.valueCents,
  panel_cents: n.panelCents,
  avg_cents: n.avgCents,
  usual_cents: n.usualCents,
  landed_cents: n.landedCents,
  change_cents: n.changeCents,
  share_percent: n.sharePercent,
});

const periodFigures = (
  snapshot: Snapshot,
  today: IsoDate,
  kind: PeriodKind,
  date: string,
  withProjected: boolean,
) => {
  const period = periodOf(kind, date);
  const { start, end } = period;
  const { soFar, projected } = cashFlowViews(snapshot, start, end, today, EXACT);
  const projectedRow = (n: FlowNodeView) => {
    const due =
      n.kind === "category" && n.categoryId && periodContains(period, today)
        ? upcomingCategoryBills(snapshot, n.categoryId, today, end)
        : [];
    const bills = due.map((b) => ({
      name: b.merchant,
      date: b.date,
      amount_cents: b.amountCents,
    }));
    return { ...flowRowOf(n), ...(bills.length ? { upcoming_bills: bills } : {}) };
  };
  return {
    from: start,
    to: end,
    ...headlineOf(soFar.headline),
    projected: headlineOf(projected.headline),
    saved_label: soFar.saved.label,
    saved_shown_cents: soFar.saved.amountCents,
    expected_income_cents: soFar.expectedIncomeCents,
    rows: soFar.nodes.map(flowRowOf),
    ...(withProjected ? { projected_rows: projected.nodes.map(projectedRow) } : {}),
  };
};

export const getCashFlow = readTool({
  name: "get_cash_flow",
  title: "Cash flow by month",
  description:
    "Income, spending and saved by month in exact cents. Month figures count only income that has landed. Projected figures add income still due. Savings rate is saved over income, a whole percent, null when income is zero or unlanded.",
  input: s.obj({
    from_month: s.month(),
    to_month: s.month(),
    period: s.describe(s.opt(s.oneOf(["day", "week", "month", "year"])), "Adds one period's rows"),
    date: s.describe(s.opt(s.date()), "A day in that period"),
    projected: s.describe(s.opt(s.bool()), "Adds the period's projected rows"),
  }),
  output: s.obj({ currency: s.str(), months: s.arr(month), period: s.opt(periodView) }),
  async run(input, ctx) {
    const { from_month: first, to_month: last, period, date } = input;
    if (!period !== !date)
      throw invalidInput("give both period and date", "Pass the two together.", {
        period: "week",
        date: "2030-01-09",
      });
    const count = [...Array(MAX_MONTHS + 1).keys()].find((i) => addMonths(first, i) >= last);
    if (first > last || count === undefined || addMonths(first, count) !== last)
      throw invalidInput(
        `ask for ${MAX_MONTHS} months or fewer, with from_month on or before to_month`,
        "Pass from_month and to_month as months, at most five years apart.",
        { from_month: "2030-01", to_month: "2030-12" },
      );
    const snapshot = await loadHistory(ctx);
    return {
      ...(period && date
        ? { period: periodFigures(snapshot, ctx.today, period, date, input.projected === true) }
        : {}),
      currency: CURRENCY,
      months: Array.from({ length: count + 1 }, (_, i) => {
        const m = addMonths(first, i);
        const views = cashFlowViews(snapshot, `${m}-01`, monthEnd(m), ctx.today, EXACT);
        return {
          month: m,
          ...headlineOf(views.soFar.headline),
          projected: headlineOf(views.projected.headline),
        };
      }),
    };
  },
});
