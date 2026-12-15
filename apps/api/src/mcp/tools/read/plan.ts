import {
  type BudgetSettings,
  billsView,
  budgetRows,
  goalProgress,
  monthOf,
  planView,
  arg as s,
  savingsProgress,
  shownSavedCents,
  sinkingFunds,
} from "@finances/core";
import { loadSnapshot } from "./load.ts";
import { CURRENCY, FORMAT, readTool } from "./tool.ts";

const NO_SETTINGS: BudgetSettings = { savingsTargetCents: 0, offCategoryIds: [], sinkingFunds: [] };

const line = s.obj({
  category_id: s.str(),
  name: s.str(),
  planned_cents: s.nullable(s.cents()),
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
});

const EXACT = { whole: false };

export const getPlan = readTool({
  name: "get_plan",
  title: "Plan for a month",
  description:
    "Planned, rollover, spent and left by category, section and plan totals, bills paid and left, the savings target against what was saved, sinking funds and goal progress. Figures are exact cents and come from the same views as the Plan and Goals screens. Month defaults to the current month.",
  input: s.obj({ month: s.opt(s.month()), response_format: FORMAT }),
  output: s.obj({
    currency: s.str(),
    month: s.month(),
    lines: s.arr(line),
    sections: s.arr(section),
    top: s.obj({ planned_cents: s.cents(), spent_cents: s.cents(), left_cents: s.cents() }),
    bills: s.obj({ paid_cents: s.cents(), left_cents: s.cents(), rows: s.arr(bill) }),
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
    goals: s.arr(
      s.obj({
        id: s.str(),
        name: s.str(),
        target_cents: s.cents(),
        saved_cents: s.cents(),
        done: s.bool(),
        projected_month: s.nullable(s.month()),
        late: s.bool(),
        target_month: s.nullable(s.month()),
      }),
    ),
  }),
  async run(input, ctx) {
    const month = input.month ?? monthOf(ctx.today);
    const snapshot = await loadSnapshot(ctx);
    const settings = snapshot.budgetSettings ?? NO_SETTINGS;
    const plan = planView(snapshot, month, { ...EXACT, showUnused: false });
    const bills = billsView(snapshot, month, ctx.today, EXACT);
    const drifts = new Map(
      budgetRows(snapshot, month, ctx.today).map((r) => [r.categoryId, r.driftCents]),
    );
    const detailed = input.response_format === "detailed";
    const saving = savingsProgress(snapshot, month, settings);
    return {
      currency: CURRENCY,
      month,
      lines: plan.sections.flatMap((sec) =>
        sec.rows.map((r) => ({
          category_id: r.id,
          name: r.name,
          planned_cents: r.planCents,
          spent_cents: r.spentCents,
          rollover_cents: r.rolloverCents,
          left_cents: r.leftCents,
          over_cents: r.overCents,
          section: sec.key,
          ...(detailed ? { drift_cents: drifts.get(r.id) ?? null } : {}),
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
        rows: bills.rows.map((b) => ({
          category_id: b.categoryId,
          name: b.name,
          due_date: b.dueDate,
          paid: b.paid,
          plan_cents: b.planCents,
          paid_cents: b.paidCents,
        })),
      },
      savings: {
        target_cents: saving.targetCents,
        saved_cents: saving.savedCents,
        income_cents: saving.incomeCents,
        rate: saving.rate,
      },
      sinking_funds: sinkingFunds(snapshot, ctx.today, settings).map((f) => ({
        category_id: f.categoryId,
        target_cents: f.targetCents,
        saved_cents: f.savedCents,
        next_due_date: f.nextDueDate,
        monthly_set_aside_cents: f.monthlySetAsideCents,
      })),
      goals: snapshot.goals.map((g) => {
        const progress = goalProgress(g, snapshot.accounts, ctx.today);
        return {
          id: g.id,
          name: g.name,
          target_cents: g.targetCents,
          saved_cents: shownSavedCents(g, progress),
          done: progress.done,
          projected_month: progress.projectedMonth,
          late: progress.late,
          target_month: g.targetMonth ?? null,
        };
      }),
    };
  },
});
