import { isImportedTotalId } from "../accounts/imported.ts";
import type { Cents, IsoDate, NetWorthPoint } from "../domain.ts";
import { type Handed, oldMoney } from "./gap.ts";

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
  takeovers: ReadonlyMap<IsoDate, string[][]>;
  partOf: ReadonlyMap<string, string>;
}

type Split = Record<string, Cents>;

const isTotal = (split: Split): boolean => Object.keys(split).some(isImportedTotalId);

const missing = (from: Split, to: Split): string[] => Object.keys(from).filter((id) => !(id in to));

const handsOver = (before: Split, after: Split, { replaced, imported }: ChangeAccounts): boolean =>
  isTotal(before) ||
  isTotal(after) ||
  (missing(before, after).some((id) => imported.has(id) && !replaced.has(id)) &&
    missing(after, before).some((id) => !imported.has(id)));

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

const handedOn = (chains: string[][], before: Split, after: Split): Handed[] =>
  chains.flatMap((ids) => {
    const id = ids.find((i) => i in before && i in after);
    return id ? [{ before: before[id] ?? 0, after: after[id] ?? 0 }] : [];
  });

const splitOff = (before: Split, after: Split, { partOf }: ChangeAccounts): Set<string> =>
  new Set(
    missing(after, before).flatMap((id) => {
      const whole = partOf.get(id);
      return whole && whole in before ? [id, whole] : [];
    }),
  );

export const notChange = (points: NetWorthPoint[], accounts: ChangeAccounts): NotChange => {
  const { old, replaced, successors, removed } = accounts;
  const result: NotChange = { cents: 0, leftOut: new Set() };
  const plain = new Set<string>();
  for (let i = 1; i < points.length; i++) {
    const point = points[i];
    const before = points[i - 1]?.accountCents;
    const after = point?.accountCents;
    if (!point || !before || !after) continue;
    const split = splitOff(before, after, accounts);
    if (handsOver(before, after, accounts)) {
      const fresh = new Set(newcomers(before, point, after, accounts));
      for (const id of missing(after, before)) {
        if (split.has(id)) continue;
        if (fresh.has(id)) result.cents += after[id] ?? 0;
        else plain.add(id);
      }
      continue;
    }
    const backfilled = new Set(point.backfilled);
    const takenOver = missing(before, after).some((id) => plain.has(id) && replaced.has(id));
    const own = (id: string) => backfilled.has(id) || accounts.imported.has(id);
    const fill = oldMoney(
      handedOn(accounts.takeovers.get(point.date) ?? [], before, after),
      missing(after, before)
        .filter((id) => !split.has(id) && !own(id) && !(takenOver && successors.has(id)))
        .map((id) => after[id] ?? 0),
      point.importedOn,
      point.date,
    );
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const from = before[id];
      const to = after[id];
      if (split.has(id)) continue;
      if (old.has(id)) result.leftOut.add(id);
      if (from === undefined) {
        if (takenOver && successors.has(id)) plain.add(id);
        else result.cents += (to ?? 0) - (own(id) ? 0 : fill(to ?? 0));
      } else if (to === undefined) {
        if (replaced.has(id) ? !plain.has(id) : removed.has(id)) result.cents -= from;
      } else if (old.has(id)) result.cents += to - from;
    }
  }
  return result;
};
