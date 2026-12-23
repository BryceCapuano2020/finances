import { views as shared } from "@finances/views";
import { account, accounts, wealth } from "./accounts.ts";
import { budget } from "./budget.ts";
import type { View } from "./context.ts";
import { firstRow } from "./first-row.ts";
import { category } from "./library.ts";
import { periodLimits } from "./period.ts";

export const views: Record<string, View> = {
  agentCap: shared.agentCap as View,
  agents: shared.agents as View,
  display: shared.display as View,
  syncStatus: shared.syncStatus as View,
  account,
  amount: shared.amount as View,
  accounts,
  activity: shared.activity as View,
  activityResult: shared.activityResult as View,
  budget,
  categories: shared.categories as View,
  categoryEditor: shared.categoryEditor as View,
  connections: shared.connections as View,
  duplicates: shared.duplicates as View,
  linkReview: shared.linkReview as View,
  category,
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
  wealth,
};
