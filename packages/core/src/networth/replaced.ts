import { accountMask } from "../accounts/name.ts";
import { daysBetween } from "../dates.ts";
import type { Account, IsoDate, NetWorthPoint } from "../domain.ts";

const SWITCH_DAYS = 7;

/** The same account under a new id: by its last four digits, or by institution without them. */
const isTwin = (a: Account, b: Account): boolean => {
  if (a.type !== b.type) return false;
  const [from, to] = [accountMask(a), accountMask(b)];
  if (from && to) return from === to;
  return a.institution.toLowerCase() === b.institution.toLowerCase();
};

interface Move {
  account: Account;
  date: IsoDate;
}

/** The accounts that leave the points because a twin joins them, as when a bank is linked. */
export const replacedAccounts = (points: NetWorthPoint[], accounts: Account[]): Set<string> => {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const joins: Move[] = [];
  const leaves: Move[] = [];
  for (let i = 1; i < points.length; i++) {
    const before = points[i - 1]?.accountCents;
    const after = points[i]?.accountCents;
    if (!before || !after) continue;
    const date = points[i]?.date ?? "";
    const moved = (from: object, to: object, into: Move[]) => {
      for (const id of Object.keys(to)) {
        const account = byId.get(id);
        if (!(id in from) && account) into.push({ account, date });
      }
    };
    moved(before, after, joins);
    moved(after, before, leaves);
  }
  const replaced = new Set<string>();
  for (const left of leaves) {
    const at = joins.findIndex(
      (j) =>
        Math.abs(daysBetween(left.date, j.date)) <= SWITCH_DAYS && isTwin(left.account, j.account),
    );
    if (at < 0) continue;
    replaced.add(left.account.id);
    joins.splice(at, 1);
  }
  return replaced;
};
