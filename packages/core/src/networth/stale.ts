import { addDays } from "../dates.ts";
import type { Account, IsoDate } from "../domain.ts";

const STALE_DAYS = 3;

export const staleAccounts = (
  accounts: Account[],
  today: IsoDate,
  lastCheck: (account: Account) => string,
): Account[] => {
  const cutoff = addDays(today, -STALE_DAYS);
  return accounts.filter(
    (a) => !a.closedOn && a.source !== "manual" && lastCheck(a).slice(0, 10) < cutoff,
  );
};
