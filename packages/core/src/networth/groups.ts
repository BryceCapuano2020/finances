import type { Account } from "../domain.ts";

const DEBT_TYPES: ReadonlySet<Account["type"]> = new Set(["credit", "loan"]);

export const isDebt = (account: Pick<Account, "type">): boolean => DEBT_TYPES.has(account.type);

export interface AccountGroups {
  assets: Account[];
  debts: Account[];
}

export const groupAccounts = (accounts: Account[]): AccountGroups => ({
  assets: accounts.filter((a) => !isDebt(a)).sort((a, b) => b.balanceCents - a.balanceCents),
  debts: accounts
    .filter(isDebt)
    .sort((a, b) => Math.abs(b.balanceCents) - Math.abs(a.balanceCents)),
});
