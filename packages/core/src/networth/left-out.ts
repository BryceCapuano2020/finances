import { shortDay } from "../dates.ts";
import type { Account, Cents, IsoDate } from "../domain.ts";
import { formatDollars } from "../money.ts";
import { shownCents } from "../views/rounding.ts";

const DAYS_LISTED = 2;

export const leftOutLine = (
  accounts: Account[],
  lastCheck: (account: Account) => string,
  today: IsoDate,
  whole: boolean,
): string | null => {
  const byDay = new Map<IsoDate, Cents>();
  for (const a of accounts) {
    const day = lastCheck(a).slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + a.balanceCents);
  }
  const days = [...byDay].sort(([a], [b]) => (a < b ? -1 : 1));
  const [oldest] = days;
  if (!oldest) return null;
  const entry = (cents: Cents, day: IsoDate): string =>
    `${formatDollars(shownCents(cents, whole), { cents: !whole })} last updated ${shortDay(day, today)}`;
  const total = days.reduce((sum, [, cents]) => sum + cents, 0);
  const entries =
    days.length > DAYS_LISTED
      ? `${entry(total, oldest[0])} or later`
      : days.map(([day, cents]) => entry(cents, day)).join(" and ");
  return `Change leaves out ${entries}`;
};
