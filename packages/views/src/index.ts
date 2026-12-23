import { amount } from "./amount.ts";
import { cashFlow } from "./cash-flow.ts";
import { categoryDraft, categoryPage } from "./category-page.ts";
import { objectHistory } from "./category-page-history-view.ts";
import type { View } from "./context.ts";
import { merchantPage } from "./merchant.ts";
import { overview } from "./overview/index.ts";
import { review, reviewCount } from "./review/index.ts";
import { savedFilters } from "./saved-filters.ts";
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
  cashFlow,
  merchantPage,
  categoryPage,
  categoryDraft,
  objectHistory,
};
