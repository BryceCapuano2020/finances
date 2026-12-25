import type {
  Account,
  Cents,
  DatedBalance,
  IsoDate,
  NetWorthBandPoint,
  OwnTransfer,
  Transaction,
} from "../domain.ts";

export { isBackfillBlocked } from "./backfill.ts";
export { currentNetWorth } from "./current.ts";
export { groupAccounts, isDebt } from "./groups.ts";
export { onePairPerRow } from "./own-moves.ts";
export { rangeSeries } from "./range.ts";
export { takeoverChains } from "./replaced.ts";
export { staleAccounts } from "./stale.ts";
export {
  alignBands,
  openBandPoint,
  splitStart,
  type WealthAxis,
  type WealthBand,
  type WealthDay,
  type WealthLayer,
  type WealthLayers,
  type WealthRow,
  type WealthTick,
  type WealthTimeline,
  wealthAxis,
  wealthBand,
  wealthLayers,
  wealthRows,
  wealthTableRows,
  wealthTimeline,
} from "./timeline.ts";
export {
  type NetWorthRange,
  type NetWorthSeriesPoint,
  type NetWorthView,
  netWorthView,
  rangeStart,
} from "./view.ts";

import { type BackfillPlan, isBackfillBlocked, planBackfill, switchDate } from "./backfill.ts";
import { upperBound } from "./bisect.ts";
import { ownMoves } from "./own-moves.ts";
import { rowsByAccount } from "./read-early.ts";
import { takeoverChains } from "./replaced.ts";
import { smoothDips } from "./smooth.ts";
import { type WealthBand, wealthBand } from "./timeline.ts";

export interface NetWorthInput {
  accounts: Account[];
  balances: DatedBalance[];
  transactions: Transaction[];
  transfers?: OwnTransfer[];
}

interface Timeline {
  accountId: string;
  band: (cents: Cents) => WealthBand;
  start: IsoDate;
  backfilled: boolean;
  changeDates: IsoDate[];
  valueAt: (date: IsoDate) => Cents | null;
  carriedAt: (date: IsoDate) => boolean;
}

const byDate = (a: DatedBalance, b: DatedBalance): number =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : 0;

const groupByAccount = (balances: DatedBalance[]): Map<string, DatedBalance[]> => {
  const groups = new Map<string, DatedBalance[]>();
  for (const b of balances) {
    const group = groups.get(b.accountId);
    if (group) group.push(b);
    else groups.set(b.accountId, [b]);
  }
  for (const [id, group] of groups) groups.set(id, smoothDips(group.sort(byDate)));
  return groups;
};

const buildTimeline = (
  accountId: string,
  account: Account | undefined,
  known: DatedBalance[],
  backfill: BackfillPlan | null,
): Timeline | null => {
  const first = known[0];
  if (!first) return null;
  const closedOn = account?.closedOn;
  const valueAt = (date: IsoDate): Cents | null => {
    if (closedOn && date >= closedOn) return null;
    const latest = known[upperBound(known, date, (b) => b.date) - 1];
    if (latest) return latest.balanceCents;
    return backfill && date >= backfill.start ? backfill.valueAt(date) : null;
  };
  return {
    accountId,
    band: (cents) => wealthBand(account, cents),
    start: backfill?.start ?? first.date,
    backfilled: backfill !== null && backfill.start < first.date,
    changeDates: [
      ...known.map((b) => b.date),
      ...(closedOn ? [closedOn] : []),
      ...(backfill ? [backfill.start, ...backfill.changeDates] : []),
    ],
    valueAt,
    carriedAt: (date) => Boolean(backfill?.flat) && date < first.date,
  };
};

const buildTimelines = (input: NetWorthInput, from: IsoDate, backfill: boolean): Timeline[] => {
  const blocked = !backfill || isBackfillBlocked(input.accounts);
  const switched = switchDate(input.accounts, input.balances);
  const start = from > switched ? from : switched;
  const accountsById = new Map(input.accounts.map((a) => [a.id, a]));
  const rowsOf = rowsByAccount(input.transactions, input.transfers ?? []);
  return [...groupByAccount(input.balances)].flatMap(([accountId, known]) => {
    const account = accountsById.get(accountId);
    const plan = blocked
      ? null
      : planBackfill(account, known, rowsOf(accountId), input.transactions, start);
    const timeline = buildTimeline(accountId, account, known, plan);
    return timeline ? [timeline] : [];
  });
};

const importDates = ({ accounts, balances }: NetWorthInput): Map<IsoDate, IsoDate> =>
  new Map(
    [...takeoverChains(accounts)].flatMap(([day, chains]): [IsoDate, IsoDate][] => {
      const ids = new Set(chains.flat());
      const dates = balances.filter((b) => ids.has(b.accountId) && b.date < day).map((b) => b.date);
      const last = dates.sort().at(-1);
      return last ? [[day, last]] : [];
    }),
  );

const bandPoint = (date: IsoDate, totals: Record<WealthBand, Cents>): NetWorthBandPoint => ({
  date,
  cashCents: totals.cash,
  investmentsCents: totals.investments,
  otherCents: totals.other,
  assetsCents: totals.cash + totals.investments + totals.other,
  liabilitiesCents: totals.debt,
});

const emptyTotals = (): Record<WealthBand, Cents> => ({
  cash: 0,
  investments: 0,
  other: 0,
  debt: 0,
});

const liveTotals = (accounts: Account[]): Record<WealthBand, Cents> => {
  const totals = emptyTotals();
  for (const a of accounts)
    if (!a.closedOn) totals[wealthBand(a, a.balanceCents)] += a.balanceCents;
  return totals;
};

const reachesLatestBalance = (balances: DatedBalance[], to: IsoDate): boolean =>
  balances.every((b) => b.date <= to);

export const netWorthSeries = (
  input: NetWorthInput,
  from: IsoDate,
  to: IsoDate,
  opts: { backfill: boolean; liveEnd?: boolean; perAccount?: boolean },
): NetWorthBandPoint[] => {
  const timelines = buildTimelines(input, from, opts.backfill);
  const earliest = timelines.map((t) => t.start).sort()[0];
  if (!earliest) return [];
  const dates = [...new Set([from, to, ...timelines.flatMap((t) => t.changeDates)])]
    .filter((d) => d >= from && d <= to && d >= earliest)
    .sort();
  const live = opts.liveEnd && reachesLatestBalance(input.balances, to);
  const imported = importDates(input);
  const split = (date: IsoDate, accountCents: Record<string, Cents>) => {
    const importedOn = imported.get(date);
    return opts.perAccount ? { accountCents, ...(importedOn ? { importedOn } : {}) } : {};
  };
  const points = dates.map((date): NetWorthBandPoint => {
    if (live && date === to) {
      const open = input.accounts.filter((a) => !a.closedOn);
      const cents = Object.fromEntries(open.map((a) => [a.id, a.balanceCents]));
      return { ...bandPoint(date, liveTotals(input.accounts)), ...split(date, cents) };
    }
    const totals = emptyTotals();
    const byAccount: Record<string, Cents> = {};
    for (const timeline of timelines) {
      const cents = timeline.valueAt(date);
      if (cents === null) continue;
      totals[timeline.band(cents)] += cents;
      byAccount[timeline.accountId] = cents;
    }
    const backfilled = timelines.filter((t) => t.backfilled && t.start === date);
    return {
      ...bandPoint(date, totals),
      ...split(date, byAccount),
      ...(opts.perAccount && backfilled.length > 0
        ? { backfilled: backfilled.map((t) => t.accountId) }
        : {}),
    };
  });
  if (!opts.perAccount) return points;
  const carried = new Map(timelines.map((t) => [t.accountId, t.carriedAt]));
  const isCarried = (id: string, date: IsoDate) => Boolean(carried.get(id)?.(date));
  const switched = switchDate(input.accounts, input.balances);
  const { accounts, transactions, transfers = [] } = input;
  const recorded = groupByAccount(input.balances);
  return ownMoves(points, accounts, transfers, transactions, recorded, isCarried, switched);
};
