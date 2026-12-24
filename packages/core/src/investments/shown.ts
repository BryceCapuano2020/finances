import { ownCheckAt } from "../accounts/checks.ts";
import type { Account, IsoDate } from "../domain.ts";
import { staleAccounts } from "../networth/stale.ts";
import { type AccountReturn, type InvestmentReturns, totalReturns } from "./returns.ts";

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
  const included = accounts.filter((a) => a.type === "investment" && !a.hidden);
  return flowsAvailable && staleAccounts(included, today, lastCheck).length === 0;
};

export const shownReturns = (
  accounts: AccountReturn[],
  stale: ReadonlySet<string>,
): InvestmentReturns => {
  const shown = accounts.map((a) =>
    stale.has(a.accountId)
      ? {
          ...a,
          valueChangeCents: null,
          netContributionsCents: null,
          marketChangeCents: null,
          twr: null,
        }
      : a,
  );
  return { accounts: shown, portfolio: totalReturns(shown) };
};
