import { views as shared } from "@finances/views";
import { account, accounts, wealth } from "./accounts.ts";
import { budget } from "./budget.ts";
import type { View } from "./context.ts";
import { firstRow } from "./first-row.ts";
import { categories, rule, rules } from "./library.ts";
import { periodLimits } from "./period.ts";

export const views: Record<string, View> = {
  account,
  amount: shared.amount as View,
  accounts,
  budget,
  categories,
  cashFlow: shared.cashFlow as View,
  merchantPage: shared.merchantPage as View,
  categoryPage: shared.categoryPage as View,
  categoryDraft: shared.categoryDraft as View,
  objectHistory: shared.objectHistory as View,
  firstRow,
  overview: shared.overview as View,
  periodLimits,
  review: shared.review as View,
  reviewCount: shared.reviewCount as View,
  categoryChoices: shared.categoryChoices as View,
  tagChoices: shared.tagChoices as View,
  rule,
  rules,
  savedFilters: shared.savedFilters as View,
  splitDraft: shared.splitDraft as View,
  transaction: shared.transaction as View,
  transactions: shared.transactions as View,
  wealth,
};
