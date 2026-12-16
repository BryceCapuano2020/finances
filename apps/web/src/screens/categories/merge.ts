import { mergeBudgetLines } from "@finances/core";
import type { Snapshot } from "../../lib/merchant.ts";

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
    budget: mergeBudgetLines(s.budget, from, into),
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
