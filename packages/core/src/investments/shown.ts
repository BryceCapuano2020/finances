import { ownCheckAt } from "../accounts/checks.ts";
import type { Account, IsoDate } from "../domain.ts";
import { staleAccounts } from "../networth/stale.ts";
import type { AccountReturn, InvestmentReturns } from "./returns.ts";

/**
 * Whether return and contribution figures can be trusted: deposits are known, so none reads as a
 * return, and every included account has a current balance.
 */
export const returnsShown = (
  flowsAvailable: boolean,
  accounts: Account[],
  today: IsoDate,
  lastCheck: (account: Account) => string = ownCheckAt,
): boolean => {
  const included = accounts.filter(
    (a) => a.type === "investment" && !a.hidden && a.balanceMissing !== "never",
  );
  return flowsAvailable && staleAccounts(included, today, lastCheck).length === 0;
};

const UNKNOWN = {
  valueChangeCents: null,
  netContributionsCents: null,
  marketChangeCents: null,
};

export const shownReturn = (row: AccountReturn, stale: ReadonlySet<string>): AccountReturn =>
  stale.has(row.accountId) ? { ...row, ...UNKNOWN, twr: null } : row;

export const shownReturns = (
  returns: InvestmentReturns,
  stale: ReadonlySet<string>,
): InvestmentReturns => {
  const { accounts, portfolio } = returns;
  const hide = (a: AccountReturn) => shownReturn(a, stale);
  const anyStale = accounts.some((a) => stale.has(a.accountId));
  return {
    ...returns,
    accounts: accounts.map(hide),
    portfolio: {
      ...portfolio,
      ...(anyStale ? UNKNOWN : {}),
      accounts: portfolio.accounts.map(hide),
    },
  };
};
