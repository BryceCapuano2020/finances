import type { ObjectTarget } from "./hashRoute.ts";
import { merchantKey, type Transaction } from "./merchant.ts";

export const merchantTarget = (tx: Transaction): ObjectTarget => ({
  kind: "merchant",
  id: merchantKey(tx.merchant),
});

export const merchantTransactions = (transactions: Transaction[], name: string): Transaction[] =>
  transactions.filter((t) => merchantKey(t.merchant) === name);
