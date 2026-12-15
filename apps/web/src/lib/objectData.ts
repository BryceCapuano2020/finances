import type { ObjectTarget } from "./hashRoute.ts";
import { merchantKey, type Transaction } from "./merchant.ts";

export const merchantTarget = (tx: Transaction): ObjectTarget => ({
  kind: "merchant",
  id: merchantKey(tx.merchant),
});

export const merchantTransactions = (transactions: Transaction[], name: string): Transaction[] =>
  transactions.filter((t) => merchantKey(t.merchant) === name);

export const merchantLogos = (
  transactions: Transaction[],
  categoryId: string,
): Map<string, string> => {
  const found = new Map<string, string>();
  for (const t of transactions) {
    const id = merchantKey(t.merchant);
    if (t.categoryId === categoryId && t.logoUrl && !found.has(id)) found.set(id, t.logoUrl);
  }
  return found;
};
