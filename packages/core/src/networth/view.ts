import { alignEnd } from "../agent/networth.ts";
import { addDays } from "../dates.ts";
import type { Account, Cents, IsoDate, NetWorthPoint } from "../domain.ts";

export type NetWorthRange = "1M" | "3M" | "6M" | "YTD" | "1Y" | "ALL";

export interface NetWorthSeriesPoint {
  date: IsoDate;
  cents: Cents;
}

export interface NetWorthView {
  series: NetWorthSeriesPoint[];
  currentCents: Cents;
  changeCents: Cents;
}

const RANGE_DAYS: Partial<Record<NetWorthRange, number>> = {
  "1M": 30,
  "3M": 90,
  "6M": 182,
  "1Y": 365,
};

export const rangeStart = (range: NetWorthRange, today: IsoDate): IsoDate | null => {
  if (range === "ALL") return null;
  if (range === "YTD") return `${today.slice(0, 4)}-01-01`;
  return addDays(today, -(RANGE_DAYS[range] ?? 0));
};

const openTotal = (accounts: Account[]): Cents =>
  accounts.filter((a) => !a.closedOn && !a.hidden).reduce((sum, a) => sum + a.balanceCents, 0);

const alignedSeries = (
  points: NetWorthPoint[],
  accounts: Account[],
  today: IsoDate,
): NetWorthSeriesPoint[] => {
  const open = openTotal(accounts);
  return alignEnd(
    points.length > 0
      ? points.map((p) => ({ date: p.date, cents: p.assetsCents + p.liabilitiesCents }))
      : [{ date: today, cents: open }],
    open,
  );
};

const heldFrom = (
  all: NetWorthSeriesPoint[],
  series: NetWorthSeriesPoint[],
  start: IsoDate | null,
): NetWorthSeriesPoint[] => {
  const before = start ? all.findLast((p) => p.date < start) : undefined;
  if (!start || !before || series[0]?.date === start) return series;
  return [{ date: start, cents: before.cents }, ...series];
};

const change = (series: NetWorthSeriesPoint[]): Cents => {
  const first = series[0];
  const last = series.at(-1);
  return first && last && series.length > 1 ? last.cents - first.cents : 0;
};

export const netWorthView = (
  points: NetWorthPoint[],
  accounts: Account[],
  today: IsoDate,
  range: NetWorthRange,
): NetWorthView => {
  const all = alignedSeries(points, accounts, today);
  const start = rangeStart(range, today);
  const series = start ? all.filter((p) => p.date >= start) : all;
  return {
    series,
    currentCents: all.at(-1)?.cents ?? 0,
    changeCents: change(heldFrom(all, series, start)),
  };
};
