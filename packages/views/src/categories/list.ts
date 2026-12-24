import { type Category, countTransactions } from "@finances/core";
import { iconFor } from "../category-icon.ts";
import { sortCategories } from "../category-order.ts";
import type { View } from "../context.ts";
import { KIND_LABELS, mergeTargets, VARIABILITY_LABELS } from "./model.ts";

const details = ({ kind, variability, rollover }: Category): string[] => [
  KIND_LABELS[kind],
  ...(kind === "expense" && variability ? [VARIABILITY_LABELS[variability]] : []),
  ...(rollover ? ["Rollover"] : []),
];

export const categoryList: View = ({ snapshot }) => {
  const all = sortCategories(snapshot.categories);
  const counts = countTransactions(snapshot.transactions);
  const row = (c: Category) => {
    const count = counts.get(c.id) ?? 0;
    return {
      id: c.id,
      name: c.name,
      icon: iconFor(snapshot.categories, c.name, c.group),
      details: details(c),
      count: String(count),
      countLabel: `${count} ${count === 1 ? "transaction" : "transactions"}`,
      hidden: c.disabled,
      canMerge: mergeTargets(c, snapshot.categories).length > 0,
    };
  };
  return {
    groups: [...new Set(all.map((c) => c.group))].map((title) => ({
      title,
      rows: all.filter((c) => c.group === title).map(row),
    })),
  };
};
