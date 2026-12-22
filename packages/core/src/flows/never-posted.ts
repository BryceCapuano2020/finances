import { isTransfer } from "../categorize/category-kind.ts";
import { addDays } from "../dates.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { pairRows } from "../sync/pair-rows.ts";
import { BANK_ID_PREFIX, type MatchableRow } from "../sync/types.ts";
import { perSnapshot } from "./memo.ts";

const IMPORTED_ID_PREFIX = "monarch:";
const POST_DAYS = 4;

const matchable = (t: Transaction): MatchableRow => ({
  id: t.id,
  date: t.date,
  amount_cents: t.amountCents,
  merchant: t.merchant,
  raw_description: t.rawDescription,
  pending: t.pending,
});

const waiting = (t: Transaction): boolean =>
  t.pending &&
  t.amountCents !== 0 &&
  t.countAsSpending === undefined &&
  !t.splits?.length &&
  t.id.startsWith(IMPORTED_ID_PREFIX);

const chargesAndRefunds = (snapshot: Snapshot): Transaction[] => {
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  return snapshot.transactions.filter((t) => {
    if (!waiting(t)) return false;
    const category = categories.get(t.categoryId ?? "");
    return !isTransfer(category) && (t.amountCents < 0 || category?.kind !== "income");
  });
};

const linkedByOwner = (snapshot: Snapshot): Set<string> =>
  new Set([
    ...(snapshot.paybackLinks ?? [])
      .filter((l) => l.confirmed)
      .flatMap((l) => [l.chargeId, l.paybackId]),
    ...(snapshot.transferPairs ?? []).filter((p) => p.confirmed).flatMap((p) => [p.outId, p.inId]),
  ]);

const pairsWithin = (rows: Transaction[], bank: Transaction[]) =>
  pairRows(rows.map(matchable), bank.map(matchable), POST_DAYS).pairs;

const unposted = (rows: Transaction[], account: Transaction[], taken: ReadonlySet<string>) => {
  const bank = account.filter((t) => t.id.startsWith(BANK_ID_PREFIX));
  const dates = bank.map((t) => t.date).sort();
  const [first, last] = [dates[0], dates.at(-1)];
  if (!first || !last) return [];
  const due = rows.filter((t) => first <= t.date && addDays(t.date, POST_DAYS) <= last);
  if (!due.length) return [];
  const posted = account.filter((t) => !t.pending && t.id.startsWith(IMPORTED_ID_PREFIX));
  const open = bank.filter((t) => !taken.has(t.id));
  const claimed = new Set(pairsWithin(posted, open).map((p) => p.right.id));
  const free = open.filter((t) => !claimed.has(t.id));
  const paired = new Set(pairsWithin(due, free).map((p) => p.left.id));
  return due.filter((t) => !paired.has(t.id)).map((t) => t.id);
};

export const neverPostedIds = perSnapshot((snapshot: Snapshot): Set<string> => {
  const live = new Set(
    snapshot.accounts.filter((a) => a.source === "plaid" && !a.closedOn).map((a) => a.id),
  );
  const linked = linkedByOwner(snapshot);
  const taken = new Set(snapshot.mergedKeepIds);
  const candidates = chargesAndRefunds(snapshot).filter(
    (t) => live.has(t.accountId) && !linked.has(t.id),
  );
  const open = candidates.filter((t) => t.neverPosted !== true);
  const found = [...new Set(open.map((t) => t.accountId))].flatMap((id) =>
    unposted(
      open.filter((t) => t.accountId === id),
      snapshot.transactions.filter((t) => t.accountId === id),
      taken,
    ),
  );
  const unjudged = new Set(open.filter((t) => t.neverPosted === undefined).map((t) => t.id));
  return new Set([
    ...candidates.filter((t) => t.neverPosted === true).map((t) => t.id),
    ...found.filter((id) => unjudged.has(id)),
  ]);
});

export const isNeverPosted = (snapshot: Snapshot, t: Transaction): boolean =>
  neverPostedIds(snapshot).has(t.id) ||
  (t.neverPosted === true && t.countAsSpending === undefined && !t.splits?.length);

export const tagUnposted = (rows: Transaction[], snapshot: Snapshot): Transaction[] => {
  const never = neverPostedIds(snapshot);
  return rows.map((t) => (never.has(t.id) ? { ...t, neverPosted: true } : t));
};

export const mayNeverPost = waiting;

export const pinUnposted = perSnapshot((snapshot: Snapshot): Snapshot => {
  if (!snapshot.transactions.some(waiting)) return snapshot;
  const never = neverPostedIds(snapshot);
  return {
    ...snapshot,
    transactions: snapshot.transactions.map((t) =>
      waiting(t) ? { ...t, neverPosted: never.has(t.id) } : t,
    ),
  };
});
