import { ownCheckAt } from "../accounts/checks.ts";
import { alignEnd } from "../agent/networth.ts";
import { addDays } from "../dates.ts";
import type { Account, Cents, IsoDate, NetWorthPoint } from "../domain.ts";
import { shownCents, type ViewOptions } from "../views/rounding.ts";
import { notChange } from "./change.ts";
import { leftOutLine } from "./left-out.ts";
import { replacedAccounts, successorAccounts, takeoverChains } from "./replaced.ts";
import { staleAccounts } from "./stale.ts";
import { oneSidedCents } from "./transfers.ts";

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
  startDate: IsoDate;
  leftOut: string | null;
  /** No accounts and no money in any range, so there is no change to show. */
  empty: boolean;
}

export interface NetWorthOptions extends ViewOptions {
  lastCheck?: (account: Account) => string;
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

export const netWorthView = (
  points: NetWorthPoint[],
  accounts: Account[],
  today: IsoDate,
  range: NetWorthRange,
  { whole = true, lastCheck = ownCheckAt }: NetWorthOptions = {},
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
  const removed = points.at(-1)?.removed ?? [];
  const leftOut = new Set([...stale.map((a) => a.id), ...removed]);
  const spanned = moved ? points.slice(-held.length) : [];
  const excluded = notChange(spanned, {
    old: leftOut,
    replaced: replacedAccounts(accounts),
    removed: new Set(removed),
    successors: successorAccounts(accounts),
    imported: new Set(accounts.filter((a) => a.source === "monarch").map((a) => a.id)),
    takeovers: takeoverChains(accounts),
    partOf: new Map(accounts.flatMap((a) => (a.partOf ? [[a.id, a.partOf]] : []))),
  });
  const transferCents = oneSidedCents(spanned, leftOut);
  const first = moved ? held[0] : all.at(-1);
  const startCents = shownCents((first?.cents ?? 0) + excluded.cents + transferCents, whole);
  const currentCents = shownCents(all.at(-1)?.cents ?? 0, whole);
  return {
    series,
    startCents,
    currentCents,
    changeCents: currentCents - startCents,
    startDate: first?.date ?? today,
    empty: accounts.length === 0 && all.every((p) => p.cents === 0),
    leftOut: leftOutLine(
      stale.filter((a) => excluded.leftOut.has(a.id)),
      lastCheck,
      today,
    ),
  };
};
