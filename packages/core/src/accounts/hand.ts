import type { Account, Cents, DatedBalance, IsoDate } from "../domain.ts";

export interface HandDay {
  accountId: string;
  date: IsoDate;
  cents: Cents;
}

export const isHandDate = (date: IsoDate, today: IsoDate) =>
  date >= FIRST_HAND_DAY && date <= today;

export const newHandId = (now: number, uuid: string) => {
  const time = now.toString(16).padStart(12, "0");
  return `hand:${time.slice(0, 8)}-${time.slice(8)}-7${uuid.slice(15)}`;
};

const lower = (a: Account) => (a.userName ?? a.name).trim().toLowerCase();

const numbered = (accounts: Account[]): Account[] => {
  const taken = new Map<string, number>();
  const marks = new Map<string, string>();
  const order = [...accounts].sort(
    (a, b) => (a.openedOn ?? "").localeCompare(b.openedOn ?? "") || a.id.localeCompare(b.id),
  );
  for (const a of order) {
    const before = taken.get(lower(a)) ?? 0;
    taken.set(lower(a), before + 1);
    if (before && a.openedOn) marks.set(a.id, String(before + 1));
  }
  return accounts.map((a) => {
    const mask = marks.get(a.id);
    return mask ? { ...a, mask } : a;
  });
};

export const withHandBalances = (accounts: Account[], days: HandDay[]): Account[] =>
  numbered(accounts).map((a) =>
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
