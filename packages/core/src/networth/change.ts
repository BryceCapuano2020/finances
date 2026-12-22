import { isImportedTotalId } from "../accounts/imported.ts";
import type { Cents, IsoDate, NetWorthPoint } from "../domain.ts";

export interface NotChange {
  cents: Cents;
  leftOut: Set<string>;
}

export interface ChangeAccounts {
  old: ReadonlySet<string>;
  replaced: ReadonlySet<string>;
  successors: ReadonlySet<string>;
  removed: ReadonlySet<string>;
  imported: ReadonlySet<string>;
  linked: ReadonlySet<string>;
  /** The first day an imported account that has balances closed. */
  firstClose: IsoDate;
}

type Split = Record<string, Cents>;

const isTotal = (split: Split): boolean => Object.keys(split).some(isImportedTotalId);

const missing = (from: Split, to: Split): string[] => Object.keys(from).filter((id) => !(id in to));

/**
 * After the first close, with a linked account already held, the switch is over: an account only
 * drawn back to a later close joined later.
 */
const handsOver = (
  before: Split,
  point: NetWorthPoint,
  after: Split,
  { replaced, imported, linked, firstClose }: ChangeAccounts,
): boolean => {
  if (isTotal(before) || isTotal(after)) return true;
  if (!missing(before, after).some((id) => imported.has(id) && !replaced.has(id))) return false;
  const over = point.date > firstClose && Object.keys(before).some((id) => linked.has(id));
  return missing(after, before).some(
    (id) => !imported.has(id) && !(over && point.backfilled?.includes(id)),
  );
};

const newcomers = (
  before: Split,
  point: NetWorthPoint,
  after: Split,
  { successors, imported }: ChangeAccounts,
): string[] => {
  const joined = missing(after, before).filter((id) => !isImportedTotalId(id));
  const backfilled = new Set(point.backfilled);
  const own = joined.some((id) => !backfilled.has(id));
  return own
    ? joined.filter((id) => backfilled.has(id) && !successors.has(id) && !imported.has(id))
    : [];
};

export const notChange = (points: NetWorthPoint[], accounts: ChangeAccounts): NotChange => {
  const { old, replaced, successors, removed } = accounts;
  const result: NotChange = { cents: 0, leftOut: new Set() };
  const plain = new Set<string>();
  for (let i = 1; i < points.length; i++) {
    const point = points[i];
    const before = points[i - 1]?.accountCents;
    const after = point?.accountCents;
    if (!point || !before || !after) continue;
    if (handsOver(before, point, after, accounts)) {
      const fresh = new Set(newcomers(before, point, after, accounts));
      for (const id of missing(after, before)) {
        if (fresh.has(id)) result.cents += after[id] ?? 0;
        else plain.add(id);
      }
      continue;
    }
    const takenOver = missing(before, after).some((id) => plain.has(id) && replaced.has(id));
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const from = before[id];
      const to = after[id];
      if (old.has(id)) result.leftOut.add(id);
      if (from === undefined) {
        if (takenOver && successors.has(id)) plain.add(id);
        else result.cents += to ?? 0;
      } else if (to === undefined) {
        if (replaced.has(id) ? !plain.has(id) : removed.has(id)) result.cents -= from;
      } else if (old.has(id)) result.cents += to - from;
    }
  }
  return result;
};
