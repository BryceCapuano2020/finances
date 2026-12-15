import {
  type BudgetSettings,
  budgetFor,
  budgetRows,
  goalContributions,
  goalProgress,
  monthOf,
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
  drift_cents: s.opt(s.nullable(s.cents())),
});

export const getPlan = readTool({
  name: "get_plan",
  title: "Plan for a month",
  description:
    "Planned and spent amounts by category with rollover, the savings target against what was saved, sinking funds and goal progress. Figures match the Plan and Goals screens. Month defaults to the current month.",
  input: s.obj({ month: s.opt(s.month()), response_format: FORMAT }),
  output: s.obj({
    currency: s.str(),
    month: s.month(),
    lines: s.arr(line),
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
    const rollovers = new Map(
      budgetFor(snapshot, month).map((l) => [l.categoryId, l.rolloverCents]),
    );
    const detailed = input.response_format === "detailed";
    const saving = savingsProgress(snapshot, month, settings);
    return {
      currency: CURRENCY,
      month,
      lines: budgetRows(snapshot, month, ctx.today).map((r) => ({
        category_id: r.categoryId,
        name: r.name,
        planned_cents: r.plannedCents,
        spent_cents: r.spentCents,
        rollover_cents: rollovers.get(r.categoryId) ?? 0,
        left_cents: r.leftCents,
        ...(detailed ? { drift_cents: r.driftCents } : {}),
      })),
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
        const progress = goalProgress(
          g,
          snapshot.accounts,
          ctx.today,
          goalContributions(snapshot.transactions, g.id),
        );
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
