import type {
  Account,
  Cents,
  DatedBalance,
  IsoDate,
  NetWorthPoint,
  Transaction,
} from "../domain.ts";

export { isBackfillBlocked } from "./backfill.ts";
export { groupAccounts, isDebt } from "./groups.ts";
export { staleAccounts } from "./stale.ts";
export {
  type NetWorthRange,
  type NetWorthSeriesPoint,
  type NetWorthView,
  netWorthView,
} from "./view.ts";

import { type BackfillPlan, isBackfillBlocked, planBackfill, switchDate } from "./backfill.ts";
import { upperBound } from "./bisect.ts";
import { isDebt } from "./groups.ts";
import { smoothDips } from "./smooth.ts";

export interface NetWorthInput {
  accounts: Account[];
  balances: DatedBalance[];
  transactions: Transaction[];
}

interface Timeline {
  debt: (cents: Cents) => boolean;
  start: IsoDate;
  changeDates: IsoDate[];
  valueAt: (date: IsoDate) => Cents | null;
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
    debt: (cents) => (account ? isDebt(account) : cents < 0),
    start: backfill?.start ?? first.date,
    changeDates: [
      ...known.map((b) => b.date),
      ...(closedOn ? [closedOn] : []),
      ...(backfill ? [backfill.start, ...backfill.changeDates] : []),
    ],
    valueAt,
  };
};

const buildTimelines = (input: NetWorthInput, from: IsoDate, backfill: boolean): Timeline[] => {
  const blocked = !backfill || isBackfillBlocked(input.accounts);
  const switched = switchDate(input.accounts, input.balances);
  const start = from > switched ? from : switched;
  const accountsById = new Map(input.accounts.map((a) => [a.id, a]));
  return [...groupByAccount(input.balances)].flatMap(([accountId, known]) => {
    const account = accountsById.get(accountId);
    const first = known[0];
    const plan = blocked || !first ? null : planBackfill(account, first, input.transactions, start);
    const timeline = buildTimeline(account, known, plan);
    return timeline ? [timeline] : [];
  });
};

const liveTotals = (
  accounts: Account[],
): Pick<NetWorthPoint, "assetsCents" | "liabilitiesCents"> => {
  const open = accounts.filter((a) => !a.closedOn);
  const total = (list: Account[]) => list.reduce((sum, a) => sum + a.balanceCents, 0);
  return {
    assetsCents: total(open.filter((a) => !isDebt(a))),
    liabilitiesCents: total(open.filter(isDebt)),
  };
};

const reachesLatestBalance = (balances: DatedBalance[], to: IsoDate): boolean =>
  balances.every((b) => b.date <= to);

export const netWorthSeries = (
  input: NetWorthInput,
  from: IsoDate,
  to: IsoDate,
  opts: { backfill: boolean; liveEnd?: boolean },
): NetWorthPoint[] => {
  const timelines = buildTimelines(input, from, opts.backfill);
  const earliest = timelines.map((t) => t.start).sort()[0];
  if (!earliest) return [];
  const dates = [...new Set([from, to, ...timelines.flatMap((t) => t.changeDates)])]
    .filter((d) => d >= from && d <= to && d >= earliest)
    .sort();
  const live = opts.liveEnd && reachesLatestBalance(input.balances, to);
  return dates.map((date) => {
    if (live && date === to) return { date, ...liveTotals(input.accounts) };
    let assetsCents = 0;
    let liabilitiesCents = 0;
    for (const timeline of timelines) {
      const cents = timeline.valueAt(date);
      if (cents === null) continue;
      if (timeline.debt(cents)) liabilitiesCents += cents;
      else assetsCents += cents;
    }
    return { date, assetsCents, liabilitiesCents };
  });
};
