import type { ReadToolDef } from "../../contract.ts";
import { listAccounts } from "./accounts.ts";
import { getCashFlow } from "./cashflow.ts";
import { listChanges } from "./changes.ts";
import { findDuplicates } from "./duplicates.ts";
import { getHoldings } from "./holdings.ts";
import { getInvestments } from "./investments.ts";
import { getNetWorth } from "./networth.ts";
import { getOverview } from "./overview.ts";
import { getPaybacks } from "./paybacks.ts";
import { getPlan } from "./plan.ts";
import { getRecurring } from "./recurring.ts";
import { getReference } from "./reference.ts";
import { getReviewQueue } from "./review.ts";
import { getRun } from "./run.ts";
import { getSchedule } from "./schedule.ts";
import { getSpending } from "./spending.ts";
import { searchTransactions } from "./transactions.ts";

export const READ_TOOLS: readonly ReadToolDef<never, unknown>[] = [
  getOverview,
  listAccounts,
  getReference,
  searchTransactions,
  findDuplicates,
  getSpending,
  getCashFlow,
  getNetWorth,
  getRecurring,
  getSchedule,
  getInvestments,
  getPlan,
  getReviewQueue,
  getPaybacks,
  listChanges,
  getRun,
  getHoldings,
];
