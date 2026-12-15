import { type Account, accountFilterIds, accountFilterOptions } from "@finances/core";

export const withMergedAccounts = (accounts: Account[], ids: string[]): string[] => {
  const options = accountFilterOptions({
    accounts,
    transactions: accounts.map((a) => ({ accountId: a.id })),
  });
  return [...new Set(ids.flatMap((id) => accountFilterIds(options, id)))];
};
