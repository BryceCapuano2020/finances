import { accent } from "./accent-colors.ts";
import { account } from "./account.ts";
import { accountClose } from "./account-close.ts";
import { activityViews } from "./activity/index.ts";
import { addEntry } from "./add-entry.ts";
import { amount } from "./amount.ts";
import { bill } from "./bill.ts";
import { budget } from "./budget.ts";
import { budgetSuggest } from "./budget-suggest.ts";
import { cashFlow } from "./cash-flow.ts";
import { categoryViews } from "./categories/index.ts";
import { categoryDraft, categoryPage } from "./category-page.ts";
import { objectHistory } from "./category-page-history-view.ts";
import { connectionViews } from "./connections/index.ts";
import type { View } from "./context.ts";
import { displayViews } from "./display/index.ts";
import { firstRun } from "./first-run.ts";
import { merchantPage } from "./merchant.ts";
import { overview } from "./overview/index.ts";
import { personPage } from "./person.ts";
import { review, reviewCount } from "./review/index.ts";
import { ruleViews } from "./rules/index.ts";
import { savedFilters } from "./saved-filters.ts";
import { schedule, scheduleDraft } from "./schedule.ts";
import { settingsViews } from "./settings/index.ts";
import { splitDraft } from "./split-draft.ts";
import { transaction } from "./transaction.ts";
import { categoryChoices, tagChoices } from "./transaction-choices.ts";
import { transactionPicks, transactions } from "./transactions.ts";
import { wealth } from "./wealth.ts";

export { type Params, prepare, type View, type ViewContext } from "./context.ts";
export { printView } from "./print.ts";

export const views: Record<string, View> = {
  accent,
  overview,
  firstRun,
  transactions,
  transactionPicks,
  transaction,
  categoryChoices,
  splitDraft,
  savedFilters,
  amount,
  addEntry,
  tagChoices,
  review,
  reviewCount,
  ...activityViews,
  ...ruleViews,
  ...categoryViews,
  ...connectionViews,
  ...displayViews,
  ...settingsViews,
  budget,
  budgetSuggest,
  schedule,
  scheduleDraft,
  bill,
  wealth,
  account,
  accountClose,
  cashFlow,
  merchantPage,
  personPage,
  categoryPage,
  categoryDraft,
  objectHistory,
};
