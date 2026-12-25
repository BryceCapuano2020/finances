import { personOf } from "@finances/core";
import type { ObjectTarget } from "./hashRoute.ts";
import { coreTransaction, sourceKey, type Transaction } from "./merchant.ts";

export const merchantTarget = (tx: Transaction): ObjectTarget => ({
  kind: "merchant",
  id: sourceKey(tx),
});

export const personTarget = (tx: Transaction, institution = ""): ObjectTarget | null => {
  const name = personOf(coreTransaction(tx), institution);
  return name ? { kind: "person", id: name } : null;
};

export const merchantTransactions = (transactions: Transaction[], name: string): Transaction[] =>
  transactions.filter((t) => sourceKey(t) === name);

export const merchantLogos = (
  transactions: Transaction[],
  categoryId: string,
): Map<string, string> => {
  const found = new Map<string, string>();
  for (const t of transactions) {
    const id = sourceKey(t);
    if (t.categoryId === categoryId && t.logoUrl && !found.has(id)) found.set(id, t.logoUrl);
  }
  return found;
};
