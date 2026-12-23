import type { Account, Holding, Transaction } from "../domain.ts";
import { withoutPostedPending } from "../flows/pending.ts";
import { accountFilterIds, accountFilterOptions } from "../views/accounts.ts";

export const accountTransactions = <T extends Transaction>(
  snapshot: { accounts: Account[]; transactions: T[] },
  accountId: string,
): T[] => {
  const ids = new Set(accountFilterIds(accountFilterOptions(snapshot), accountId));
  const mine = snapshot.transactions.filter((t) => ids.has(t.accountId));
  return (withoutPostedPending(mine) as T[]).sort((a, b) => b.date.localeCompare(a.date));
};

export const accountHoldings = (
  snapshot: { holdings: Holding[] },
  accountId: string,
): Holding[] =>
  snapshot.holdings
    .filter((h) => h.accountId === accountId)
    .sort((a, b) => b.valueCents - a.valueCents || a.symbol.localeCompare(b.symbol));
