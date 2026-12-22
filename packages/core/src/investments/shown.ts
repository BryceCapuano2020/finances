import { ownCheckAt } from "../accounts/checks.ts";
import type { Account, IsoDate } from "../domain.ts";
import { staleAccounts } from "../networth/stale.ts";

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
