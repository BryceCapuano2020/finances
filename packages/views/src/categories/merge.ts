import { mergeBudgetLines, mergeOlderCategory, type Snapshot } from "@finances/core";

export const mergeCategoryInto = <S extends Snapshot>(s: S, from: string, into: string): S => {
  const swap = (id: string) => (id === from ? into : id);
  const settings = s.budgetSettings;
  return {
    ...s,
    categories: s.categories.filter((c) => c.id !== from),
    transactions: s.transactions.map((t) => ({
      ...t,
      categoryId: t.categoryId === null ? null : swap(t.categoryId),
      ...(t.splits && {
        splits: t.splits.map((l) => ({
          ...l,
          categoryId: l.categoryId === from ? into : l.categoryId,
        })),
      }),
    })),
    recurring: s.recurring.map((r) => (r.categoryId === from ? { ...r, categoryId: into } : r)),
    ...(s.schedule && {
      schedule: s.schedule.map((e) => (e.categoryId === from ? { ...e, categoryId: into } : e)),
    }),
    budget: mergeBudgetLines(s.budget, from, into),
    ...(s.older && { older: mergeOlderCategory(s.older, from, into) }),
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
