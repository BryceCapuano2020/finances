import type { Cents, NetWorthPoint } from "../domain.ts";

export interface NotChange {
  /** The part of the movement across the points that is not growth or loss. */
  cents: Cents;
  /** Whether an old balance was found in the points and left out. */
  leftOutOld: boolean;
}

/**
 * Splits the movement across the points into what counts as change and what does not: the first
 * balance of an account that joins, the last of one that a twin replaces, and every move of an old
 * one. Any other account that leaves drops to zero.
 * A point with no split by account is never guessed about.
 */
export const notChange = (
  points: NetWorthPoint[],
  old: ReadonlySet<string>,
  replaced: ReadonlySet<string>,
): NotChange => {
  const result: NotChange = { cents: 0, leftOutOld: false };
  for (let i = 1; i < points.length; i++) {
    const before = points[i - 1]?.accountCents;
    const after = points[i]?.accountCents;
    if (!before || !after) continue;
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const from = before[id];
      const to = after[id];
      if (old.has(id)) result.leftOutOld = true;
      if (from === undefined) result.cents += to ?? 0;
      else if (to === undefined) {
        if (replaced.has(id)) result.cents -= from;
      } else if (old.has(id)) result.cents += to - from;
    }
  }
  return result;
};
