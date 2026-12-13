import type { Category } from "@finances/core";
import { categoryIconKey } from "../../lib/categoryIcon.ts";

const norm = (text: string) => text.trim().toLowerCase();

export const sortCategories = (categories: Category[]): Category[] =>
  [...categories].sort(
    (a, b) =>
      norm(a.group).localeCompare(norm(b.group)) || norm(a.name).localeCompare(norm(b.name)),
  );

export const fitKind = (draft: Category): Category =>
  draft.kind === "expense"
    ? { ...draft, variability: draft.variability ?? "flexible" }
    : { ...draft, variability: null, rollover: false };

export const duplicateOf = (draft: Category, categories: Category[]): string | null =>
  categories.find(
    (c) =>
      c.id !== draft.id && norm(c.name) === norm(draft.name) && norm(c.group) === norm(draft.group),
  )?.group ?? null;

export const settleDraft = (draft: Category, categories: Category[]): Category => {
  const group = draft.group.trim();
  const before = categories.find((c) => c.id === draft.id);
  const renamed = before !== undefined && before.name !== draft.name.trim();
  return {
    ...draft,
    name: draft.name.trim(),
    group: categories.find((c) => norm(c.group) === norm(group))?.group ?? group,
    emoji: renamed && draft.emoji === "" ? categoryIconKey(before.name, before.group) : draft.emoji,
  };
};

export const isDirty = (saved: Category, draft: Category): boolean =>
  JSON.stringify(saved) !== JSON.stringify(draft);

export const countTransactions = (
  transactions: { categoryId: string | null }[],
): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const t of transactions)
    if (t.categoryId) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
  return counts;
};

export const mergeTargets = (from: Category, categories: Category[]): Category[] =>
  sortCategories(categories.filter((c) => c.id !== from.id && c.kind === from.kind));
