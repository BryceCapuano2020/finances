import { type Category, type CategoryKind, fitCategory, type Variability } from "@finances/core";
import { iconFor } from "../category-icon.ts";
import { text, type View } from "../context.ts";
import {
  blankCategory,
  duplicateOf,
  KIND_LABELS,
  MAX_CATEGORY_NAME,
  mergeTargets,
  VARIABILITY_LABELS,
} from "./model.ts";

const KINDS: CategoryKind[] = ["expense", "income", "transfer"];
const BUDGET_TYPES: Variability[] = ["fixed", "flexible", "non_monthly"];

export const categoryEditor: View = ({ snapshot }, params = {}) => {
  const { categories } = snapshot;
  const id = text(params, "id");
  const saved = id === null ? undefined : categories.find((c) => c.id === id);
  const start: Category = saved ?? blankCategory("");
  const typed: Category = {
    ...start,
    name: text(params, "name") ?? start.name,
    group: text(params, "group") ?? start.group,
  };
  const taken = duplicateOf(typed, categories);
  const fitted = fitCategory(start);
  return {
    found: id === null || saved !== undefined,
    title: id === null ? "New category" : start.name || "Category",
    draft: {
      name: start.name,
      group: start.group,
      kind: start.kind,
      variability: fitted.variability ?? "flexible",
      rollover: start.rollover,
      hidden: start.disabled,
    },
    maxName: MAX_CATEGORY_NAME,
    taken: taken === null ? null : `Already in ${taken}`,
    canSave: typed.name.trim() !== "" && typed.group.trim() !== "" && taken === null,
    groups: [...new Set(categories.map((c) => c.group))].sort((a, b) => a.localeCompare(b)),
    kinds: KINDS.map((value) => ({ value, label: KIND_LABELS[value] })),
    budgetTypes: BUDGET_TYPES.map((value) => ({ value, label: VARIABILITY_LABELS[value] })),
    targets: saved
      ? mergeTargets(saved, categories).map((c) => ({
          id: c.id,
          name: c.name,
          group: c.group,
          icon: iconFor(categories, c.name, c.group),
        }))
      : [],
  };
};
