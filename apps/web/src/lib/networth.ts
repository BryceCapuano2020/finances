import { type Account, addDays, type IsoDate, type NetWorthPoint } from "@finances/core";
import { HISTORY_DAYS } from "./constants.ts";

export type Range = "1M" | "3M" | "1Y" | "ALL";
export const RANGES: Range[] = ["1M", "3M", "1Y", "ALL"];

export interface SeriesPoint {
  date: IsoDate;
  cents: number;
}

export const rangeDays = (range: Range): number =>
  ({ "1M": 30, "3M": 90, "1Y": 365, ALL: HISTORY_DAYS })[range];

export const netWorth = (accounts: Account[]): number =>
  accounts.reduce((sum, a) => sum + a.balanceCents, 0);

export const currentNetWorth = (points: NetWorthPoint[], accounts: Account[]): number => {
  const last = points.at(-1);
  return last ? last.assetsCents + last.liabilitiesCents : netWorth(accounts);
};

export const netWorthSeries = (
  points: NetWorthPoint[],
  accounts: Account[],
  today: IsoDate,
): SeriesPoint[] =>
  points.length > 0
    ? points.map((p) => ({ date: p.date, cents: p.assetsCents + p.liabilitiesCents }))
    : [{ date: today, cents: netWorth(accounts) }];

export const lastDays = (series: SeriesPoint[], today: IsoDate, days: number): SeriesPoint[] =>
  series.filter((p) => p.date >= addDays(today, -days));

export const changeOver = (series: SeriesPoint[], today: IsoDate, days: number): number => {
  const window = lastDays(series, today, days);
  const first = window[0];
  const last = window.at(-1);
  return first && last ? last.cents - first.cents : 0;
};
