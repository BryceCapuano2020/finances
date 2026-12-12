import type {
  Account,
  Cents,
  DatedBalance,
  IsoDate,
  NetWorthPoint,
  Transaction,
} from "../domain.ts";

export { isBackfillBlocked } from "./backfill.ts";

import { type BackfillPlan, isBackfillBlocked, planBackfill, switchDate } from "./backfill.ts";
import { smoothDips } from "./smooth.ts";

export interface NetWorthInput {
  accounts: Account[];
  balances: DatedBalance[];
  transactions: Transaction[];
}

interface Timeline {
  start: IsoDate;
  changeDates: IsoDate[];
  valueAt: (date: IsoDate) => Cents | null;
}

const byDate = (a: DatedBalance, b: DatedBalance): number =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : 0;

const groupByAccount = (balances: DatedBalance[]): Map<string, DatedBalance[]> => {
  const groups = new Map<string, DatedBalance[]>();
  for (const b of balances) groups.set(b.accountId, [...(groups.get(b.accountId) ?? []), b]);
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
    const latest = known.findLast((b) => b.date <= date);
    if (latest) return latest.balanceCents;
    return backfill && date >= backfill.start ? backfill.valueAt(date) : null;
  };
  return {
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
  const start = from > switchDate(input.accounts) ? from : switchDate(input.accounts);
  return [...groupByAccount(input.balances)].flatMap(([accountId, known]) => {
    const account = input.accounts.find((a) => a.id === accountId);
    const first = known[0];
    const plan = blocked || !first ? null : planBackfill(account, first, input.transactions, start);
    const timeline = buildTimeline(account, known, plan);
    return timeline ? [timeline] : [];
  });
};

const liveTotals = (
  accounts: Account[],
): Pick<NetWorthPoint, "assetsCents" | "liabilitiesCents"> => {
  const open = accounts.filter((a) => !a.closedOn).map((a) => a.balanceCents);
  return {
    assetsCents: open.filter((c) => c >= 0).reduce((sum, c) => sum + c, 0),
    liabilitiesCents: open.filter((c) => c < 0).reduce((sum, c) => sum + c, 0),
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
      if (cents >= 0) assetsCents += cents;
      else liabilitiesCents += cents;
    }
    return { date, assetsCents, liabilitiesCents };
  });
};
