import { addDays } from "../dates.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { pairRows } from "../sync/pair-rows.ts";
import { BANK_ID_PREFIX, type MatchableRow } from "../sync/types.ts";
import { perSnapshot } from "./memo.ts";

const IMPORTED_ID_PREFIX = "monarch:";
// How long the feed must run past a charge before its silence says the charge never posted.
const POST_DAYS = 4;

const matchable = (t: Transaction): MatchableRow => ({
  id: t.id,
  date: t.date,
  amount_cents: t.amountCents,
  merchant: t.merchant,
  raw_description: t.rawDescription,
  pending: t.pending,
});

// A split is made by hand, so it vouches for the charge as much as including it does.
const waiting = (t: Transaction): boolean =>
  t.pending &&
  t.amountCents < 0 &&
  t.countAsSpending === undefined &&
  !t.splits?.length &&
  t.id.startsWith(IMPORTED_ID_PREFIX);

// Dropping a charge the owner linked would leave its payback or its other side counting alone.
const linkedByOwner = (snapshot: Snapshot): Set<string> =>
  new Set([
    ...(snapshot.paybackLinks ?? []).filter((l) => l.confirmed).map((l) => l.chargeId),
    ...(snapshot.transferPairs ?? []).filter((p) => p.confirmed).map((p) => p.outId),
  ]);

const unposted = (charges: Transaction[], bank: Transaction[]): string[] => {
  const dates = bank.map((t) => t.date).sort();
  const [first, last] = [dates[0], dates.at(-1)];
  if (!first || !last) return [];
  // A feed that starts after a charge could never have brought it.
  const due = charges.filter((t) => first <= t.date && addDays(t.date, POST_DAYS) <= last);
  if (!due.length) return [];
  const { pairs } = pairRows(due.map(matchable), bank.map(matchable), POST_DAYS);
  const paired = new Set(pairs.map((p) => p.left.id));
  return due.filter((t) => !paired.has(t.id)).map((t) => t.id);
};

/**
 * Imported pending charges that will never post: the account has a live bank feed, the feed reaches
 * back to the charge and at least 4 days past it, and no bank row pairs with it. Nothing stored
 * changes, and the owner including, splitting or linking one counts it again.
 */
export const neverPostedIds = perSnapshot((snapshot: Snapshot): Set<string> => {
  const live = new Set(
    snapshot.accounts.filter((a) => a.source === "plaid" && !a.closedOn).map((a) => a.id),
  );
  const linked = linkedByOwner(snapshot);
  const candidates = snapshot.transactions.filter(
    (t) => live.has(t.accountId) && waiting(t) && !linked.has(t.id),
  );
  const accounts = new Set(candidates.map((t) => t.accountId));
  return new Set(
    [...accounts].flatMap((id) =>
      unposted(
        candidates.filter((t) => t.accountId === id),
        snapshot.transactions.filter((t) => t.accountId === id && t.id.startsWith(BANK_ID_PREFIX)),
      ),
    ),
  );
});

/**
 * Writes each decision onto its row, for a caller that is about to count part of the ledger: the
 * rows it drops may be the ones the decision rests on.
 */
export const pinUnposted = (snapshot: Snapshot): Snapshot => {
  const never = neverPostedIds(snapshot);
  return {
    ...snapshot,
    transactions: snapshot.transactions.map((t) =>
      waiting(t) ? { ...t, countAsSpending: !never.has(t.id) } : t,
    ),
  };
};
