import type { Cents, NetWorthPoint } from "../domain.ts";

export interface NotChange {
  cents: Cents;
  leftOut: Set<string>;
}

export const notChange = (
  points: NetWorthPoint[],
  old: ReadonlySet<string>,
  replaced: ReadonlySet<string>,
): NotChange => {
  const result: NotChange = { cents: 0, leftOut: new Set() };
  for (let i = 1; i < points.length; i++) {
    const before = points[i - 1]?.accountCents;
    const after = points[i]?.accountCents;
    if (!before || !after) continue;
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const from = before[id];
      const to = after[id];
      if (old.has(id)) result.leftOut.add(id);
      if (from === undefined) result.cents += to ?? 0;
      else if (to === undefined) {
        if (replaced.has(id)) result.cents -= from;
      } else if (old.has(id)) result.cents += to - from;
    }
  }
  return result;
};
