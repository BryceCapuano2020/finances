import type { Account, IsoDate, Transaction } from "@finances/core";
import { addDays } from "./dates.ts";

export type Range = "1M" | "3M" | "1Y" | "ALL";
export const RANGES: Range[] = ["1M", "3M", "1Y", "ALL"];

export interface SeriesPoint {
  date: IsoDate;
  cents: number;
}

export const rangeDays = (range: Range): number =>
  ({ "1M": 30, "3M": 90, "1Y": 365, ALL: 365 })[range];

export const netWorth = (accounts: Account[]): number =>
  accounts.reduce((sum, a) => sum + a.balanceCents, 0);

export const netWorthSeries = (
  accounts: Account[],
  transactions: Transaction[],
  today: IsoDate,
  days: number,
): SeriesPoint[] => {
  const ids = new Set(accounts.map((a) => a.id));
  const deltaByDate = new Map<IsoDate, number>();
  for (const t of transactions) {
    if (ids.has(t.accountId))
      deltaByDate.set(t.date, (deltaByDate.get(t.date) ?? 0) + t.amountCents);
  }
  const points: SeriesPoint[] = [];
  let cents = netWorth(accounts);
  for (let i = 0; i <= days; i++) {
    const date = addDays(today, -i);
    points.push({ date, cents });
    cents -= deltaByDate.get(date) ?? 0;
  }
  return points.reverse();
};

export const changeOver = (series: SeriesPoint[], days: number): number => {
  const last = series.at(-1);
  const first = series[Math.max(0, series.length - 1 - days)];
  return last && first ? last.cents - first.cents : 0;
};
