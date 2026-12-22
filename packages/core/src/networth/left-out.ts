import { shortDay } from "../dates.ts";
import type { Account, IsoDate } from "../domain.ts";

export const leftOutLine = (
  accounts: Account[],
  lastCheck: (account: Account) => string,
  today: IsoDate,
): string | null => {
  const days = accounts.map((a) => lastCheck(a).slice(0, 10)).sort();
  const [oldest] = days;
  if (!oldest) return null;
  const count = `${days.length} ${days.length === 1 ? "account" : "accounts"}`;
  const later = oldest === days.at(-1) ? "" : " or later";
  return `Change leaves out ${count} last updated ${shortDay(oldest, today)}${later}`;
};
