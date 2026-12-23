import { overview } from "@finances/views/overview/index";
import { account, accounts, wealth } from "./accounts.ts";
import { budget } from "./budget.ts";
import type { View } from "./context.ts";
import { firstRow } from "./first-row.ts";
import { categories, category, rule, rules } from "./library.ts";
import { periodLimits } from "./period.ts";
import { review, transaction, transactions } from "./transactions.ts";

export const views: Record<string, View> = {
  account,
  accounts,
  budget,
  categories,
  category,
  firstRow,
  overview,
  periodLimits,
  review,
  rule,
  rules,
  transaction,
  transactions,
  wealth,
};
