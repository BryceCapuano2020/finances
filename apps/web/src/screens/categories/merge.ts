import { mergeBudgetLines, mergeOlderCategory } from "@finances/core";
import type { Snapshot } from "../../lib/merchant.ts";

export const mergeCategoryInto = (s: Snapshot, from: string, into: string): Snapshot => {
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

/**
 * Reverse `mergeCategoryInto` on the current snapshot. Only rows the merge
 * changed (found in `before`) are put back; later edits to anything else stay.
 */
export const unmergeCategory = (
  current: Snapshot,
  before: Snapshot,
  from: string,
  into: string,
): Snapshot => {
  const back = <T extends { id: string; categoryId: string | null }>(
    ids: Set<string>,
    row: T,
  ): T => (ids.has(row.id) && row.categoryId === into ? { ...row, categoryId: from } : row);
  const idsOf = <T extends { id: string; categoryId: string | null }>(rows: T[]) =>
    new Set(rows.filter((r) => r.categoryId === from).map((r) => r.id));
  const txIds = idsOf(before.transactions);
  const recurringIds = idsOf(before.recurring);
  const scheduleIds = idsOf(before.schedule ?? []);
  const fromCategory = before.categories.find((c) => c.id === from);
  const months = new Set(before.budget.filter((l) => l.categoryId === from).map((l) => l.month));
  const touched = (l: { month: string; categoryId: string }) =>
    months.has(l.month) && (l.categoryId === from || l.categoryId === into);
  const ruleBefore = new Map(before.rules.map((r) => [r.id, r]));
  const settings = current.budgetSettings;
  const readSince =
    before.older &&
    JSON.stringify(current.older) !== JSON.stringify(mergeOlderCategory(before.older, from, into));
  const prior = before.budgetSettings;
  return {
    ...current,
    categories:
      fromCategory && !current.categories.some((c) => c.id === from)
        ? [...current.categories, fromCategory]
        : current.categories,
    transactions: current.transactions.map((t) => back(txIds, t)),
    recurring: current.recurring.map((r) => back(recurringIds, r)),
    ...(current.schedule && { schedule: current.schedule.map((e) => back(scheduleIds, e)) }),
    ...(before.older && !readSince && { older: before.older }),
    budget: [...current.budget.filter((l) => !touched(l)), ...before.budget.filter(touched)],
    rules: current.rules.map((r) => {
      const old = ruleBefore.get(r.id)?.actions;
      if (!old) return r;
      const actions = { ...r.actions };
      if (old.setCategoryId === from && actions.setCategoryId === into)
        actions.setCategoryId = from;
      if (old.paybackCategoryId === from && actions.paybackCategoryId === into)
        actions.paybackCategoryId = from;
      return { ...r, actions };
    }),
    ...(settings && {
      budgetSettings: {
        ...settings,
        offCategoryIds: prior?.offCategoryIds.includes(from)
          ? [
              ...new Set([
                ...settings.offCategoryIds.filter(
                  (id) => id !== into || prior.offCategoryIds.includes(into),
                ),
                from,
              ]),
            ]
          : settings.offCategoryIds,
        sinkingFunds: settings.sinkingFunds.map((f, i) =>
          prior?.sinkingFunds[i]?.categoryId === from && f.categoryId === into
            ? { ...f, categoryId: from }
            : f,
        ),
      },
    }),
  };
};
