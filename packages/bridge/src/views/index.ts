import { views as shared } from "@finances/views";
import { accounts } from "./accounts.ts";
import type { View } from "./context.ts";
import { firstRow } from "./first-row.ts";
import { categories, rule, rules } from "./library.ts";
import { periodLimits } from "./period.ts";

export const views: Record<string, View> = {
  account: shared.account as View,
  amount: shared.amount as View,
  accounts,
  bill: shared.bill as View,
  budget: shared.budget as View,
  budgetSuggest: shared.budgetSuggest as View,
  schedule: shared.schedule as View,
  scheduleDraft: shared.scheduleDraft as View,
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
  wealth: shared.wealth as View,
};
