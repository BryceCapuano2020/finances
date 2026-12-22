import { isImportedTotalId } from "../accounts/imported.ts";
import type { Cents, NetWorthPoint } from "../domain.ts";

export interface NotChange {
  cents: Cents;
  leftOut: Set<string>;
}

const splitOf = (point: NetWorthPoint | undefined): Record<string, Cents> | null => {
  const split = point?.accountCents;
  return split && !Object.keys(split).some(isImportedTotalId) ? split : null;
};

const handsOver = (
  before: Record<string, Cents>,
  after: Record<string, Cents>,
  replaced: ReadonlySet<string>,
  imported: ReadonlySet<string>,
): boolean =>
  Object.keys(before).some((id) => !(id in after) && imported.has(id) && !replaced.has(id)) &&
  Object.keys(after).some((id) => !(id in before) && !imported.has(id));

export const notChange = (
  points: NetWorthPoint[],
  old: ReadonlySet<string>,
  replaced: ReadonlySet<string>,
  imported: ReadonlySet<string> = new Set(),
): NotChange => {
  const result: NotChange = { cents: 0, leftOut: new Set() };
  for (let i = 1; i < points.length; i++) {
    const before = splitOf(points[i - 1]);
    const after = splitOf(points[i]);
    if (!before || !after) continue;
    const handover = handsOver(before, after, replaced, imported);
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const from = before[id];
      const to = after[id];
      if (old.has(id)) result.leftOut.add(id);
      if (from === undefined) result.cents += handover ? 0 : (to ?? 0);
      else if (to === undefined) {
        if (replaced.has(id) && !handover) result.cents -= from;
      } else if (old.has(id)) result.cents += to - from;
    }
  }
  return result;
};
