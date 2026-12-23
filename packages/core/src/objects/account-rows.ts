import type { Account, Holding, Transaction } from "../domain.ts";
import { withoutPostedPending } from "../flows/pending.ts";
import { takeovers } from "../networth/replaced.ts";
import { looselySame } from "../sync/words.ts";
import { accountFilterIds, accountFilterOptions } from "../views/accounts.ts";

type Rows<T> = { accounts: Account[]; transactions: T[] };

const copiesOf = (accounts: Account[], account: Account): Account[] => {
  const only = (mine: Account, theirs: Account) =>
    accounts.every(
      (a) =>
        a.source !== mine.source ||
        a.institution === mine.institution ||
        !looselySame(a.institution, theirs.institution),
    );
  return accounts.filter(
    (other) =>
      other.institution === account.institution ||
      (other.source !== account.source &&
        looselySame(other.institution, account.institution) &&
        only(other, account) &&
        only(account, other)),
  );
};

export const accountLead = (accounts: Account[], accountId: string): string => {
  const replaced = takeovers(accounts);
  const known = new Set(accounts.map((a) => a.id));
  const chain = new Set([accountId]);
  for (const id of chain) {
    const next = replaced.get(id);
    if (next && known.has(next)) chain.add(next);
  }
  return [...chain].at(-1) ?? accountId;
};

export const accountRowIds = (snapshot: Rows<Transaction>, accountId: string): string[] => {
  const byId = new Map(snapshot.accounts.map((a) => [a.id, a]));
  const options = accountFilterOptions(snapshot, [...byId.keys()]);
  const links = [...takeovers(snapshot.accounts)];
  const found = new Set([accountId]);
  for (const id of found) {
    const account = byId.get(id);
    if (!account) continue;
    const named = accountFilterIds(options, id).flatMap((other) => byId.get(other) ?? []);
    const linked = links.flatMap(([old, next]) => (old === id ? [next] : next === id ? [old] : []));
    for (const next of [...copiesOf(named, account).map((a) => a.id), ...linked])
      if (byId.has(next)) found.add(next);
  }
  return [...found].sort();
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
