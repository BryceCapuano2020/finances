import type { ReadToolDef } from "../../contract.ts";
import { listAccounts } from "./accounts.ts";
import { getCashFlow } from "./cashflow.ts";
import { listChanges } from "./changes.ts";
import { getInvestments } from "./investments.ts";
import { getNetWorth } from "./networth.ts";
import { getOverview } from "./overview.ts";
import { getPerformance } from "./performance.ts";
import { getPlan } from "./plan.ts";
import { getRecurring } from "./recurring.ts";
import { getReference } from "./reference.ts";
import { getReviewQueue } from "./review.ts";
import { getSpending } from "./spending.ts";
import { searchTransactions } from "./transactions.ts";

export const READ_TOOLS: readonly ReadToolDef<never, unknown>[] = [
  getOverview,
  listAccounts,
  getReference,
  searchTransactions,
  getSpending,
  getCashFlow,
  getNetWorth,
  getRecurring,
  getInvestments,
  getPlan,
  getReviewQueue,
  listChanges,
  getPerformance,
];
