import { addMonths, cashFlowViews, invalidInput, monthEnd, arg as s } from "@finances/core";
import { loadSnapshot } from "./load.ts";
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

export const getCashFlow = readTool({
  name: "get_cash_flow",
  title: "Cash flow by month",
  description:
    "Income, spending and saved by month, as the Cash flow screen shows them, in exact cents. The month's own figures count only income that has landed. The projected figures add income still due. Savings rate is saved divided by income, rounded to a whole percent, and null when income is zero or has not landed.",
  input: s.obj({ from_month: s.month(), to_month: s.month() }),
  output: s.obj({ currency: s.str(), months: s.arr(month) }),
  async run(input, ctx) {
    const { from_month: first, to_month: last } = input;
    const count = [...Array(MAX_MONTHS + 1).keys()].find((i) => addMonths(first, i) >= last);
    if (first > last || count === undefined || addMonths(first, count) !== last)
      throw invalidInput(
        `ask for ${MAX_MONTHS} months or fewer, with from_month on or before to_month`,
        "Pass from_month and to_month as months, at most five years apart.",
        { from_month: "2030-01", to_month: "2030-12" },
      );
    const snapshot = await loadSnapshot(ctx, `${first}-01`);
    return {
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
