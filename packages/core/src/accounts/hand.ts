import type { Account, Cents, DatedBalance, IsoDate } from "../domain.ts";

export interface HandDay {
  accountId: string;
  date: IsoDate;
  cents: Cents;
}

export const withHandBalances = (accounts: Account[], days: HandDay[]): Account[] =>
  accounts.map((a) =>
    a.openedOn
      ? {
          ...a,
          balanceCents: days.reduce(
            (sum, d) => (d.accountId === a.id ? sum + d.cents : sum),
            a.balanceCents,
          ),
        }
      : a,
  );

export const FIRST_HAND_DAY = "2000-01-01";

export const handBalances = (openings: HandDay[], days: HandDay[]): DatedBalance[] =>
  openings.flatMap(({ accountId, date: openedOn, cents }) => {
    const moved = new Map<IsoDate, Cents>([[openedOn, 0]]);
    for (const d of days)
      if (d.accountId === accountId) moved.set(d.date, (moved.get(d.date) ?? 0) + d.cents);
    let running = cents;
    return [...moved]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, change]) => {
        running += change;
        return { accountId, date, balanceCents: running, exact: true as const };
      });
  });
