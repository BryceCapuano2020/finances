import {
  categoryMonthly,
  categoryPace,
  categoryTopMerchants,
  type IsoMonth,
  invalidInput,
  type MerchantSpend,
  merchantAverageCents,
  merchantMonthly,
  merchantRows,
  merchantSpentCents,
  merchantTopCategoryId,
  merchantVersusUsual,
  merchantWeekday,
  merchantWeekdayAverageCents,
  monthOf,
  type Snapshot,
  arg as s,
  sourceMerchantOf,
} from "@finances/core";
import type { ToolContext } from "../../contract.ts";

const top = s.arr(s.obj({ merchant: s.str(), name: s.str(), spent_cents: s.cents() }));

export const categoryPage = s.obj({
  spent_cents: s.cents(),
  planned_cents: s.cents(),
  avg_month_cents: s.cents(),
  avg_to_date_cents: s.cents(),
  against: s.nullable(s.oneOf(["plan", "avg"])),
  gap_cents: s.cents(),
  months: s.arr(s.obj({ month: s.str(), spent_cents: s.cents(), planned_cents: s.cents() })),
  top_merchants_month: top,
  top_merchants_year: top,
});

export const merchantPage = s.obj({
  merchant: s.str(),
  category_id: s.nullable(s.str()),
  spent_cents: s.cents(),
  average_cents: s.cents(),
  weekday_average_cents: s.cents(),
  usual_to_date_cents: s.nullable(s.cents()),
  gap_cents: s.nullable(s.cents()),
  months: s.arr(s.obj({ month: s.str(), spent_cents: s.cents() })),
  weekdays_from_monday_cents: s.arr(s.cents()),
});

const topOf = (rows: MerchantSpend[]) =>
  rows.map((m) => ({ merchant: m.id, name: m.name, spent_cents: m.cents }));

export const categoryPageOf = (
  ctx: ToolContext,
  snapshot: Snapshot,
  id: string,
  month: IsoMonth,
) => {
  if (!snapshot.categories.some((c) => c.id === id))
    throw invalidInput("No category with that id", "Use an id from get_reference.", {
      category: "groceries",
    });
  const months = categoryMonthly(snapshot, id, monthOf(ctx.today), month);
  if (!months.some((m) => m.month === month))
    throw invalidInput(
      "a category page covers this month and the last 12 months",
      "Pass a month in them.",
      {
        month: monthOf(ctx.today),
        category: id,
      },
    );
  const pace = categoryPace(snapshot, id, month, ctx.today);
  const merchants = categoryTopMerchants(snapshot, id, month);
  return {
    spent_cents: pace.spentCents,
    planned_cents: pace.plannedCents,
    avg_month_cents: pace.avgMonthCents,
    avg_to_date_cents: pace.avgToDateCents,
    against: pace.against,
    gap_cents: pace.gapCents,
    months: months.map((m) => ({
      month: m.month,
      spent_cents: m.cents,
      planned_cents: m.plannedCents,
    })),
    top_merchants_month: topOf(merchants.month),
    top_merchants_year: topOf(merchants.year),
  };
};

export const merchantPageOf = (ctx: ToolContext, snapshot: Snapshot, asked: string) => {
  const rows = merchantRows(snapshot);
  const id = rows.some((t) => sourceMerchantOf(t) === asked)
    ? asked
    : rows.map((t) => (t.merchant === asked ? sourceMerchantOf(t) : null)).find(Boolean);
  if (!id)
    throw invalidInput("No merchant by that name", "Use a merchant from search_transactions.", {
      merchant: "Corner Shop",
    });
  const usual = merchantVersusUsual(snapshot, id, ctx.today);
  return {
    merchant: id,
    category_id: merchantTopCategoryId(rows, id),
    spent_cents: merchantSpentCents(snapshot, id, ctx.today),
    average_cents: merchantAverageCents(snapshot, id, ctx.today),
    weekday_average_cents: merchantWeekdayAverageCents(snapshot, id, ctx.today),
    usual_to_date_cents: usual.complete ? usual.usualToDateCents : null,
    gap_cents: usual.complete ? usual.gapCents : null,
    months: merchantMonthly(snapshot, id, ctx.today).map((m) => ({
      month: m.month,
      spent_cents: m.cents,
    })),
    weekdays_from_monday_cents: merchantWeekday(snapshot, id, ctx.today).map((d) => d.cents),
  };
};
