import type { Account, Holding, Transaction } from "../domain.ts";
import { withoutPostedPending } from "../flows/pending.ts";
import { takeovers, withTakenOver } from "../networth/replaced.ts";
import { looselySame } from "../sync/words.ts";
import { accountFilterIds, accountFilterOptions } from "../views/accounts.ts";

type Rows<T> = { accounts: Account[]; transactions: T[] };

export const accountRowIds = (snapshot: Rows<Transaction>, accountId: string): string[] => {
  const replaced = takeovers(snapshot.accounts);
  const lead = replaced.get(accountId) ?? accountId;
  const byId = new Map(snapshot.accounts.map((a) => [a.id, a]));
  const sameBank = (a?: Account, b?: Account) =>
    a?.institution === b?.institution ||
    (a?.source !== b?.source && looselySame(a?.institution ?? "", b?.institution ?? ""));
  const copies = accountFilterIds(accountFilterOptions(snapshot), lead).filter((id) =>
    sameBank(byId.get(lead), byId.get(id)),
  );
  return [...new Set(copies.flatMap((id) => withTakenOver(id, replaced)))].sort();
};

export const accountTransactions = <T extends Transaction>(
  snapshot: Rows<T>,
  accountId: string,
): T[] => {
  const ids = new Set(accountRowIds(snapshot, accountId));
  const mine = snapshot.transactions.filter((t) => ids.has(t.accountId));
  return (withoutPostedPending(mine) as T[]).sort((a, b) => b.date.localeCompare(a.date));
};

export const accountHoldings = (snapshot: { holdings: Holding[] }, accountId: string): Holding[] =>
  snapshot.holdings
    .filter((h) => h.accountId === accountId)
    .sort((a, b) => b.valueCents - a.valueCents || a.symbol.localeCompare(b.symbol));
