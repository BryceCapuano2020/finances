import type { BudgetLine } from "@finances/core";
import type { Snapshot } from "../../lib/merchant.ts";

const mergeLines = (lines: BudgetLine[], from: string, into: string): BudgetLine[] => {
  const byMonth = new Map<string, BudgetLine>();
  for (const line of lines) {
    const moved = line.categoryId === from ? { ...line, categoryId: into } : line;
    const key = `${moved.month}|${moved.categoryId}`;
    const held = byMonth.get(key);
    byMonth.set(
      key,
      held
        ? {
            ...held,
            plannedCents: held.plannedCents + moved.plannedCents,
            rolloverCents: held.rolloverCents + moved.rolloverCents,
          }
        : moved,
    );
  }
  return [...byMonth.values()];
};

export const mergeCategoryInto = (s: Snapshot, from: string, into: string): Snapshot => {
  const swap = (id: string) => (id === from ? into : id);
  const settings = s.budgetSettings;
  return {
    ...s,
    categories: s.categories.filter((c) => c.id !== from),
    transactions: s.transactions.map((t) =>
      t.categoryId === from ? { ...t, categoryId: into } : t,
    ),
    recurring: s.recurring.map((r) => (r.categoryId === from ? { ...r, categoryId: into } : r)),
    budget: mergeLines(s.budget, from, into),
    rules: s.rules.map((r) => ({
      ...r,
      actions: {
        ...r.actions,
        ...(r.actions.setCategoryId && { setCategoryId: swap(r.actions.setCategoryId) }),
        ...(r.actions.paybackCategoryId && {
          paybackCategoryId: swap(r.actions.paybackCategoryId),
        }),
      },
    })),
    ...(settings && {
      budgetSettings: {
        ...settings,
        offCategoryIds: [...new Set(settings.offCategoryIds.map(swap))],
        sinkingFunds: settings.sinkingFunds.map((f) => ({ ...f, categoryId: swap(f.categoryId) })),
      },
    }),
  };
};
