import {
  categoryBarsEnd,
  categoryMonthly,
  categoryPace,
  categoryTopMerchants,
  type IsoMonth,
  invalidInput,
  type MerchantSpend,
  merchantKnownAverageCents,
  merchantMonthly,
  merchantRows,
  merchantSpentCents,
  merchantTopCategoryId,
  merchantVersusUsual,
  merchantWeekday,
  merchantWeekdayAverageCents,
  monthOf,
  personFigures,
  personRows,
  personSummary,
  ruleActivity,
  ruleAverageMonth,
  type Snapshot,
  arg as s,
  sourceMerchantOf,
} from "@finances/core";
import type { ToolContext } from "../../contract.ts";
import { visibleRules } from "../../limited.ts";
import { loadSnapshot } from "./load.ts";

const top = s.arr(s.obj({ merchant: s.str(), name: s.str(), spent_cents: s.cents() }));

export const categoryPage = s.obj({
  spent_cents: s.cents(),
  planned_cents: s.cents(),
  avg_month_cents: s.describe(s.nullable(s.cents()), "Null means not known"),
  avg_to_date_cents: s.describe(s.nullable(s.cents()), "Null means not known"),
  against: s.nullable(s.oneOf(["plan", "avg"])),
  gap_cents: s.describe(s.nullable(s.cents()), "Null when there is nothing to compare"),
  months: s.arr(s.obj({ month: s.str(), spent_cents: s.cents(), planned_cents: s.cents() })),
  top_merchants_month: top,
  top_merchants_year: top,
});

export const merchantPage = s.obj({
  merchant: s.str(),
  category_id: s.nullable(s.str()),
  spent_cents: s.cents(),
  average_cents: s.describe(s.nullable(s.cents()), "Null means not known"),
  weekday_average_cents: s.cents(),
  usual_to_date_cents: s.nullable(s.cents()),
  gap_cents: s.nullable(s.cents()),
  months: s.arr(s.obj({ month: s.str(), spent_cents: s.cents() })),
  weekdays_from_monday_cents: s.arr(s.cents()),
});

export const personPage = s.obj({
  in_cents: s.cents(),
  out_cents: s.cents(),
  net_cents: s.describe(s.cents(), "Out minus in"),
  average_in_cents: s.describe(s.nullable(s.cents()), "Null means not known"),
  average_out_cents: s.describe(s.nullable(s.cents()), "Null means not known"),
  months: s.arr(s.obj({ month: s.str(), in_cents: s.cents(), out_cents: s.cents() })),
});

export const rulePage = s.obj({
  matches: s.int(0),
  since: s.describe(s.nullable(s.str()), "First month the matches are counted from"),
  average_month: s.describe(s.nullable(s.int(0)), "Null means not known"),
  months: s.arr(s.obj({ month: s.str(), count: s.int(0) })),
});

export const activityOfRule = async (ctx: ToolContext, id: string) => {
  if (!visibleRules(ctx, await ctx.ledger.rules()).some((r) => r.id === id))
    throw invalidInput("No rule with that id", "Use an id from get_reference.", {
      rule: "rule-1",
    });
  return ruleActivity(await loadSnapshot(ctx), id, ctx.today);
};

export const rulePageOf = async (ctx: ToolContext, id: string) => {
  const activity = await activityOfRule(ctx, id);
  return {
    matches: activity.rows.length,
    since: activity.since,
    average_month: ruleAverageMonth(activity, ctx.today),
    months: activity.months,
  };
};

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
  const current = monthOf(ctx.today);
  if (month > current)
    throw invalidInput("a category page is not for a month to come", "Pass this month or before.", {
      month: current,
      category: id,
    });
  const months = categoryMonthly(snapshot, id, categoryBarsEnd(current, month), month);
  const pace = categoryPace(snapshot, id, month, ctx.today);
  const merchants = categoryTopMerchants(snapshot, id, month);
  return {
    spent_cents: pace.spentCents,
    planned_cents: pace.plannedCents,
    avg_month_cents: pace.avgKnown ? pace.avgMonthCents : null,
    avg_to_date_cents: pace.avgKnown ? pace.avgToDateCents : null,
    against: pace.against,
    gap_cents: pace.against === null ? null : pace.gapCents,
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
    average_cents: merchantKnownAverageCents(snapshot, id, ctx.today),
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

export const personPageOf = (ctx: ToolContext, snapshot: Snapshot, name: string) => {
  if (personRows(snapshot, name).length === 0)
    throw invalidInput("No person by that name", "Use the name a payment app row carries.", {
      person: "Sam Lee",
    });
  const page = personSummary(snapshot, name, ctx.today);
  const figures = personFigures(page, false);
  return {
    in_cents: figures.inCents,
    out_cents: figures.outCents,
    net_cents: figures.netCents,
    average_in_cents: page.averageInCents,
    average_out_cents: page.averageOutCents,
    months: page.months.map((m) => ({
      month: m.month,
      in_cents: m.inCents,
      out_cents: m.outCents,
    })),
  };
};
