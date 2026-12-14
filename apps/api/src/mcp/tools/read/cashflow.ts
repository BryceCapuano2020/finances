import {
  addMonths,
  invalidInput,
  landedCents,
  landedFigures,
  monthEnd,
  arg as s,
} from "@finances/core";
import { loadSnapshot } from "./load.ts";
import { CURRENCY, readTool } from "./tool.ts";

const MAX_MONTHS = 60;
const RATE_DIGITS = 10_000;

const month = s.obj({
  month: s.month(),
  income_cents: s.cents(),
  spending_cents: s.cents(),
  saved_cents: s.cents(),
  savings_rate: s.nullable(s.num()),
});

export const getCashFlow = readTool({
  name: "get_cash_flow",
  title: "Cash flow by month",
  description:
    "Income, spending and saved by month, as the Cash flow screen shows them. Only income that has landed counts. Savings rate is saved divided by income, and null when income is zero. Amounts are whole dollars unless the Show cents preference is on.",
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
    const { showCents } = await ctx.ledger.preferences();
    const figures = showCents ? landedCents : landedFigures;
    return {
      currency: CURRENCY,
      months: Array.from({ length: count + 1 }, (_, i) => {
        const m = addMonths(first, i);
        const landed = figures(snapshot, `${m}-01`, monthEnd(m), ctx.today);
        const saved = landed.incomeCents - landed.spentCents;
        return {
          month: m,
          income_cents: landed.incomeCents,
          spending_cents: landed.spentCents,
          saved_cents: saved,
          savings_rate:
            landed.incomeCents > 0
              ? Math.round(Math.max(-1, Math.min(1, saved / landed.incomeCents)) * RATE_DIGITS) /
                RATE_DIGITS
              : null,
        };
      }),
    };
  },
});
