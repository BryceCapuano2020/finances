import { accountRowName } from "../accounts/name.ts";
import type { Account, Cents, IsoDate, NetWorthPoint } from "../domain.ts";

export interface NetWorthJoin {
  date: IsoDate;
  names: string[];
}

export interface NotChange {
  /** The part of the movement across the points that is not growth or loss. */
  cents: Cents;
  /** Whether an old balance was found in the points and left out. */
  leftOutOld: boolean;
  joins: NetWorthJoin[];
}

/**
 * Splits the movement across the points into what counts as change and what does not: the first
 * balance of an account that joins, the last of one that leaves, and every move of an old one.
 * A point with no split by account is never guessed about.
 */
export const notChange = (
  points: NetWorthPoint[],
  accounts: Account[],
  old: ReadonlySet<string>,
): NotChange => {
  const names = new Map(accounts.map((a) => [a.id, accountRowName(a)]));
  const result: NotChange = { cents: 0, leftOutOld: false, joins: [] };
  for (let i = 1; i < points.length; i++) {
    const before = points[i - 1]?.accountCents;
    const after = points[i]?.accountCents;
    if (!before || !after) continue;
    const joined: string[] = [];
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const from = before[id];
      const to = after[id];
      if (old.has(id)) result.leftOutOld = true;
      if (from === undefined) {
        result.cents += to ?? 0;
        const name = names.get(id);
        if (name) joined.push(name);
      } else if (to === undefined) result.cents -= from;
      else if (old.has(id)) result.cents += to - from;
    }
    if (joined.length > 0) result.joins.push({ date: points[i]?.date ?? "", names: joined });
  }
  return result;
};
