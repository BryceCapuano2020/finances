import {
  autoBudget,
  type BudgetSettings,
  billCardRows,
  billsCardFigures,
  billsView,
  budgetFor,
  categoriesWithHistory,
  categoryAverages,
  monthEnd,
  monthLines,
  monthOf,
  monthSavingsRate,
  periodLimits,
  planView,
  planViews,
  arg as s,
  savingsProgress,
  sinkingFunds,
  suggestBudget,
  thirdPaycheck,
  usualByCategory,
  withoutBillMoney,
} from "@finances/core";
import { historyFrom, loadHistory, loadSnapshot } from "./load.ts";
import { CURRENCY, FORMAT, readTool } from "./tool.ts";

const NO_SETTINGS: BudgetSettings = { savingsTargetCents: 0, offCategoryIds: [], sinkingFunds: [] };

const line = s.obj({
  category_id: s.str(),
  name: s.str(),
  planned_cents: s.nullable(s.cents()),
  plan_line_cents: s.cents(),
  spent_cents: s.cents(),
  rollover_cents: s.cents(),
  left_cents: s.nullable(s.cents()),
  over_cents: s.cents(),
  section: s.str(),
  drift_cents: s.opt(s.nullable(s.cents())),
});

const section = s.obj({
  key: s.str(),
  label: s.str(),
  planned_cents: s.cents(),
  spent_cents: s.cents(),
  left_cents: s.cents(),
  category_ids: s.arr(s.str()),
});

const bill = s.obj({
  category_id: s.str(),
  name: s.str(),
  due_date: s.date(),
  paid: s.bool(),
  plan_cents: s.cents(),
  paid_cents: s.nullable(s.cents()),
  entry_ids: s.arr(s.str()),
});

const EXACT = { whole: false };

export const getPlan = readTool({
  name: "get_plan",
  title: "Plan for a month",
  description:
    "Plan, rollover, spent, left, drift by category; section and budget totals; bills paid and left (card_*: Bills header); savings; sinking funds. A section can exceed its lines by unlisted Bills. plan_line_cents: what set_plan writes. Exact cents. Month: now.",
  input: s.obj({ month: s.opt(s.month()), response_format: FORMAT }),
  output: s.obj({
    currency: s.str(),
    month: s.month(),
    lines: s.arr(line),
    off_category_ids: s.arr(s.str()),
    averages: s.opt(
      s.arr(
        s.obj({
          category_id: s.str(),
          avg_month_cents: s.cents(),
          avg_to_date_cents: s.describe(s.nullable(s.cents()), "Null means not known"),
        }),
      ),
    ),
    sections: s.arr(section),
    flexible_vs_avg_cents: s.opt(s.cents()),
    top: s.obj({ planned_cents: s.cents(), spent_cents: s.cents(), left_cents: s.cents() }),
    bills: s.obj({
      paid_cents: s.cents(),
      left_cents: s.cents(),
      card_paid_cents: s.cents(),
      card_total_cents: s.cents(),
      rows: s.arr(bill),
    }),
    savings: s.obj({
      target_cents: s.cents(),
      saved_cents: s.cents(),
      income_cents: s.cents(),
      rate: s.nullable(s.num()),
    }),
    sinking_funds: s.arr(
      s.obj({
        category_id: s.str(),
        target_cents: s.cents(),
        saved_cents: s.cents(),
        next_due_date: s.date(),
        monthly_set_aside_cents: s.cents(),
      }),
    ),
    third_paycheck: s.opt(s.obj({ paydays: s.arr(s.date()), route_to_savings_cents: s.cents() })),
    suggested: s.opt(s.arr(s.obj({ category_id: s.str(), planned_cents: s.cents() }))),
  }),
  async run(input, ctx) {
    const month = input.month ?? monthOf(ctx.today);
    const app = await loadSnapshot(ctx);
    const onApp = monthEnd(month) >= periodLimits(app, ctx.today).first;
    const snapshot = onApp ? app : await loadHistory(ctx);
    const settings = snapshot.budgetSettings ?? NO_SETTINGS;
    const plan = planView(snapshot, month, { ...EXACT, showUnused: false });
    const tile = planViews(snapshot, month, {
      ...EXACT,
      showUnused: month >= monthOf(ctx.today) && !budgetFor(snapshot, month).length,
      keep: categoriesWithHistory(snapshot, month, ctx.today),
      averages: true,
      today: ctx.today,
      ...(onApp ? { historyFrom: historyFrom(ctx) } : {}),
    }).shown.flexibleTile;
    const reference = !tile
      ? 0
      : month < monthOf(ctx.today)
        ? tile.avgMonthCents
        : tile.avgToDateCents;
    const bills = billsView(snapshot, month, ctx.today, EXACT);
    const dues = billCardRows(snapshot, month, ctx.today);
    const card = billsCardFigures(
      plan.sections.find((sec) => sec.key === "fixed"),
      bills,
    );
    const drifts = new Map(
      usualByCategory(snapshot, `${month}-01`, monthEnd(month), ctx.today).map((r) => [
        r.categoryId,
        r.driftCents,
      ]),
    );
    const stored = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l.plannedCents]));
    const saving = savingsProgress(snapshot, month, settings);
    const third = month < monthOf(ctx.today) ? null : thirdPaycheck(snapshot, month);
    const unplanned =
      month >= monthOf(ctx.today) &&
      !budgetFor(snapshot, month).length &&
      !monthLines(snapshot.budget, month).length;
    const suggested =
      unplanned && input.response_format === "detailed"
        ? suggestBudget([], autoBudget(snapshot, month)).map((l) => ({
            category_id: l.categoryId,
            planned_cents: l.plannedCents,
          }))
        : undefined;
    const averages =
      input.response_format === "detailed"
        ? categoryAverages(withoutBillMoney(snapshot), month, ctx.today)
            .filter((a) => a.avgMonthCents > 0)
            .map((a) => ({
              category_id: a.categoryId,
              avg_month_cents: a.avgMonthCents,
              avg_to_date_cents: month > monthOf(ctx.today) ? null : a.avgToDateCents,
            }))
        : undefined;
    return {
      ...(averages ? { averages } : {}),
      ...(tile && reference > 0 ? { flexible_vs_avg_cents: tile.vsAvgCents } : {}),
      ...(suggested ? { suggested } : {}),
      ...(third
        ? {
            third_paycheck: {
              paydays: third.paydays,
              route_to_savings_cents: third.routeToSavingsCents,
            },
          }
        : {}),
      currency: CURRENCY,
      month,
      off_category_ids: settings.offCategoryIds,
      lines: plan.sections.flatMap((sec) =>
        sec.rows.map((r) => ({
          category_id: r.id,
          name: r.name,
          planned_cents: r.planCents,
          plan_line_cents: stored.get(r.id) ?? 0,
          spent_cents: r.spentCents,
          rollover_cents: r.rolloverCents,
          left_cents: r.leftCents,
          over_cents: r.overCents,
          section: sec.key,
          drift_cents: drifts.get(r.id) ?? null,
        })),
      ),
      sections: plan.sections.map((sec) => ({
        key: sec.key,
        label: sec.label,
        planned_cents: sec.plannedCents,
        spent_cents: sec.spentCents,
        left_cents: sec.leftCents,
        category_ids: sec.rows.map((r) => r.id),
      })),
      top: {
        planned_cents: plan.top.plannedCents,
        spent_cents: plan.top.spentCents,
        left_cents: plan.top.leftCents,
      },
      bills: {
        paid_cents: bills.paidCents,
        left_cents: bills.leftCents,
        card_paid_cents: card.paidCents,
        card_total_cents: card.totalCents,
        rows: bills.rows.map((b, i) => ({
          category_id: b.categoryId,
          name: b.name,
          due_date: b.dueDate,
          paid: b.paid,
          plan_cents: b.planCents,
          paid_cents: b.paidCents,
          entry_ids: dues[i]?.entries.map((e) => e.id) ?? [],
        })),
      },
      savings: {
        target_cents: saving.targetCents,
        saved_cents: saving.savedCents,
        income_cents: saving.incomeCents,
        rate: monthSavingsRate(snapshot, month, ctx.today),
      },
      sinking_funds: sinkingFunds(snapshot, ctx.today, settings).map((f) => ({
        category_id: f.categoryId,
        target_cents: f.targetCents,
        saved_cents: f.savedCents,
        next_due_date: f.nextDueDate,
        monthly_set_aside_cents: f.monthlySetAsideCents,
      })),
    };
  },
});
