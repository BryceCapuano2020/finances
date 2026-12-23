import type { Snapshot } from "../domain.ts";
import { demoAccounts } from "./accounts.ts";
import { demoBudget } from "./budget.ts";
import { demoCategories } from "./categories.ts";
import { demoHoldings } from "./holdings.ts";
import { demoRules } from "./rules.ts";
import { demoSchedule } from "./schedule.ts";
import { DEMO_TODAY } from "./today.ts";
import { demoTransactions, demoTransfers } from "./transactions.ts";

export const demoSnapshot = (): Snapshot => {
  const transactions = demoTransactions();
  return {
    asOf: DEMO_TODAY,
    accounts: demoAccounts(),
    categories: demoCategories(),
    transactions,
    transferPairs: demoTransfers(transactions),
    budgetSettings: {
      savingsTargetCents: 100_000,
      offCategoryIds: [],
      sinkingFunds: [{ categoryId: "travel", targetCents: 90_000, dueDate: "2027-07-12" }],
    },
    paybackLinks: [
      { id: "pl2", chargeId: "t-gear", paybackId: "t-lee", confirmed: true },
      { id: "pl3", chargeId: "t-market-split", paybackId: "t-market-lee", confirmed: true },
    ],
    tags: [
      { id: "trip", name: "trip" },
      { id: "work", name: "work" },
    ],
    budget: demoBudget(),
    recurring: [],
    schedule: demoSchedule(),
    rules: demoRules(),
    holdings: demoHoldings(),
  };
};
