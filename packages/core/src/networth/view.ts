import { alignEnd } from "../agent/networth.ts";
import { addDays } from "../dates.ts";
import type { Account, Cents, IsoDate, NetWorthPoint } from "../domain.ts";
import { shownCents, type ViewOptions } from "../views/rounding.ts";
import { type NetWorthJoin, notChange } from "./change.ts";
import { staleAccounts } from "./stale.ts";

export type { NetWorthJoin } from "./change.ts";

export interface OldBalance {
  asOf: IsoDate;
  cents: Cents;
}

export type NetWorthRange = "1M" | "3M" | "6M" | "YTD" | "1Y" | "ALL";

export interface NetWorthSeriesPoint {
  date: IsoDate;
  cents: Cents;
}

export interface NetWorthView {
  series: NetWorthSeriesPoint[];
  /** The figure the range starts from, as shown beside the current figure. */
  startCents: Cents;
  currentCents: Cents;
  /** The shown current figure minus the shown start figure, so the three figures agree. */
  changeCents: Cents;
  /** The day the change is measured from. */
  startDate: IsoDate;
  /** The change covers only accounts with a current balance. */
  liveOnly: boolean;
  /** Balances older than 3 days, by the day each was last checked. */
  old: OldBalance[];
  /** Days in the range on which an account's history begins. */
  joins: NetWorthJoin[];
}

export interface NetWorthOptions extends ViewOptions {
  lastCheck?: (account: Account) => string;
}

const oldBalances = (
  stale: Account[],
  lastCheck: (account: Account) => string,
  whole: boolean,
): OldBalance[] => {
  const byDay = new Map<IsoDate, Cents>();
  for (const a of stale) {
    const day = lastCheck(a).slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + a.balanceCents);
  }
  return [...byDay]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([asOf, cents]) => ({ asOf, cents: shownCents(cents, whole) }));
};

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

export const netWorthView = (
  points: NetWorthPoint[],
  accounts: Account[],
  today: IsoDate,
  range: NetWorthRange,
  { whole = true, lastCheck = (a: Account) => a.updatedAt }: NetWorthOptions = {},
): NetWorthView => {
  const all = alignedSeries(points, accounts, today);
  const start = rangeStart(range, today);
  const series = start ? all.filter((p) => p.date >= start) : all;
  const held = heldFrom(all, series, start);
  const moved = held.length > 1;
  const stale = staleAccounts(
    accounts.filter((a) => !a.hidden),
    today,
    lastCheck,
  );
  const excluded = notChange(
    moved ? points.slice(-held.length) : [],
    accounts,
    new Set(stale.map((a) => a.id)),
  );
  const first = moved ? held[0] : all.at(-1);
  const startCents = shownCents((first?.cents ?? 0) + excluded.cents, whole);
  const currentCents = shownCents(all.at(-1)?.cents ?? 0, whole);
  return {
    series,
    startCents,
    currentCents,
    changeCents: currentCents - startCents,
    startDate: first?.date ?? today,
    liveOnly: excluded.leftOutOld,
    old: oldBalances(stale, lastCheck, whole),
    joins: excluded.joins,
  };
};
