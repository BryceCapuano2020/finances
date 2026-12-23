import { activityViews } from "./activity/index.ts";
import { amount } from "./amount.ts";
import { categoryViews } from "./categories/index.ts";
import { connectionViews } from "./connections/index.ts";
import type { View } from "./context.ts";
import { displayViews } from "./display/index.ts";
import { overview } from "./overview/index.ts";
import { review, reviewCount } from "./review/index.ts";
import { ruleViews } from "./rules/index.ts";
import { savedFilters } from "./saved-filters.ts";
import { settingsViews } from "./settings/index.ts";
import { splitDraft } from "./split-draft.ts";
import { transaction } from "./transaction.ts";
import { categoryChoices, tagChoices } from "./transaction-choices.ts";
import { transactions } from "./transactions.ts";

export { type Params, prepare, type View, type ViewContext } from "./context.ts";
export { printView } from "./print.ts";

export const views: Record<string, View> = {
  overview,
  transactions,
  transaction,
  categoryChoices,
  splitDraft,
  savedFilters,
  amount,
  tagChoices,
  review,
  reviewCount,
  ...activityViews,
  ...ruleViews,
  ...categoryViews,
  ...connectionViews,
  ...displayViews,
  ...settingsViews,
};
