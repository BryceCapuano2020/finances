import type { Category, CategoryKind, Variability } from "@finances/core";
import { writtenGroup } from "@finances/core";
import { categoryIconKey } from "../category-icon.ts";
import { sortCategories } from "../category-order.ts";

export const MAX_CATEGORY_NAME = 40;

export const KIND_LABELS: Record<CategoryKind, string> = {
  expense: "Expense",
  income: "Income",
  transfer: "Transfer",
};

export const VARIABILITY_LABELS: Record<Variability, string> = {
  fixed: "Fixed",
  flexible: "Flex",
  non_monthly: "Non-monthly",
};

export const blankCategory = (id: string): Category => ({
  id,
  name: "",
  group: "",
  kind: "expense",
  variability: "flexible",
  rollover: false,
  emoji: "",
  disabled: false,
});

const norm = (text: string) => text.trim().toLowerCase();

export const duplicateOf = (draft: Category, categories: Category[]): string | null =>
  categories.find(
    (c) =>
      c.id !== draft.id && norm(c.name) === norm(draft.name) && norm(c.group) === norm(draft.group),
  )?.group ?? null;

export const settleDraft = (draft: Category, categories: Category[]): Category => {
  const before = categories.find((c) => c.id === draft.id);
  const renamed = before !== undefined && before.name !== draft.name.trim();
  return {
    ...draft,
    name: draft.name.trim(),
    group: writtenGroup(draft.group, categories),
    emoji: renamed && draft.emoji === "" ? categoryIconKey(before.name, before.group) : draft.emoji,
  };
};

export const mergeTargets = (from: Category, categories: Category[]): Category[] =>
  sortCategories(categories.filter((c) => c.id !== from.id && c.kind === from.kind));
