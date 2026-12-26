import { accountRowName } from "../accounts/name.ts";
import type { Account, Transaction } from "../domain.ts";

export interface AccountFilterOption {
  id: string;
  name: string;
  accountIds: string[];
}

const keyOf = (a: Account): string =>
  a.openedOn ? a.id : `${accountRowName(a).toLowerCase()}|${a.type}`;

export const accountFilterOptions = (
  snapshot: {
    accounts: Account[];
    transactions: Pick<Transaction, "accountId">[];
  },
  named: string[] = [],
): AccountFilterOption[] => {
  const withRows = new Set([...snapshot.transactions.map((t) => t.accountId), ...named]);
  const groups = new Map<string, Account[]>();
  for (const a of snapshot.accounts) groups.set(keyOf(a), [...(groups.get(keyOf(a)) ?? []), a]);
  return [...groups.values()]
    .filter((copies) => copies.some((a) => withRows.has(a.id)))
    .map((copies) => {
      const ids = copies.map((a) => a.id).sort();
      const lead = copies.find((a) => a.source === "plaid") ?? (copies[0] as Account);
      return { id: ids[0] as string, name: accountRowName(lead), accountIds: ids };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
};

export const accountFilterIds = (options: AccountFilterOption[], accountId: string): string[] =>
  options.find((o) => o.accountIds.includes(accountId))?.accountIds ?? [accountId];

/** The ids, each with every copy of the same merged account. */
export const withMergedAccounts = (accounts: Account[], ids: string[]): string[] => {
  const options = accountFilterOptions({
    accounts,
    transactions: accounts.map((a) => ({ accountId: a.id })),
  });
  return [...new Set(ids.flatMap((id) => accountFilterIds(options, id)))];
};
