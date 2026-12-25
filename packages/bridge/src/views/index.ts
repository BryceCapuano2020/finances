import { views as shared } from "@finances/views";
import { accounts } from "./accounts.ts";
import type { View } from "./context.ts";
import { firstRow } from "./first-row.ts";
import { periodLimits } from "./period.ts";
import { runUndo } from "./run-undo.ts";

export const views: Record<string, View> = {
  agentCap: shared.agentCap as View,
  agents: shared.agents as View,
  display: shared.display as View,
  syncStatus: shared.syncStatus as View,
  activity: shared.activity as View,
  activityResult: shared.activityResult as View,
  runUndo,
  categories: shared.categories as View,
  categoryEditor: shared.categoryEditor as View,
  connections: shared.connections as View,
  duplicates: shared.duplicates as View,
  linkReview: shared.linkReview as View,
  account: shared.account as View,
  amount: shared.amount as View,
  accounts,
  bill: shared.bill as View,
  budget: shared.budget as View,
  budgetSuggest: shared.budgetSuggest as View,
  schedule: shared.schedule as View,
  scheduleDraft: shared.scheduleDraft as View,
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
  ruleEditor: shared.ruleEditor as View,
  ruleList: shared.ruleList as View,
  savedFilters: shared.savedFilters as View,
  splitDraft: shared.splitDraft as View,
  transaction: shared.transaction as View,
  transactions: shared.transactions as View,
  transactionPicks: shared.transactionPicks as View,
  wealth: shared.wealth as View,
};
