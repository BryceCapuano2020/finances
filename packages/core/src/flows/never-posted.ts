import { isTransfer } from "../categorize/category-kind.ts";
import { addDays } from "../dates.ts";
import type { IsoDate, Snapshot, Transaction } from "../domain.ts";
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

const chargesAndRefunds = (snapshot: Snapshot, rows: Transaction[]): Transaction[] => {
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  return rows.filter((t) => {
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

const judgedIds = perSnapshot((snapshot: Snapshot): Set<string> => {
  const live = new Set(
    snapshot.accounts.filter((a) => a.source === "plaid" && !a.closedOn).map((a) => a.id),
  );
  const linked = linkedByOwner(snapshot);
  const taken = new Set(snapshot.mergedKeepIds);
  const rows = [...snapshot.transactions, ...(snapshot.evidence ?? [])];
  const open = chargesAndRefunds(snapshot, rows).filter(
    (t) => live.has(t.accountId) && !linked.has(t.id),
  );
  return new Set(
    [...new Set(open.map((t) => t.accountId))].flatMap((id) =>
      unposted(
        open.filter((t) => t.accountId === id),
        rows.filter((t) => t.accountId === id),
        taken,
      ),
    ),
  );
});

export const neverPostedIds = (snapshot: Snapshot): ReadonlySet<string> =>
  snapshot.unpostedIds ?? judgedIds(snapshot);

export const isNeverPosted = (snapshot: Snapshot, t: Transaction): boolean =>
  neverPostedIds(snapshot).has(t.id);

export const mayNeverPost = waiting;

export const pinUnposted = (snapshot: Snapshot): Snapshot =>
  snapshot.evidence || snapshot.transactions.some(waiting)
    ? { ...snapshot, unpostedIds: neverPostedIds(snapshot) }
    : snapshot;

const chains = (rows: Transaction[]): Transaction[][] => {
  const found: Transaction[][] = [];
  const open = new Map<number, Transaction[]>();
  for (const t of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const chain = open.get(t.amountCents);
    const last = chain?.at(-1);
    if (chain && last && t.date <= addDays(last.date, POST_DAYS)) chain.push(t);
    else {
      const next = [t];
      open.set(t.amountCents, next);
      found.push(next);
    }
  }
  return found;
};

export const postingEvidence = (full: Snapshot, from: IsoDate): Transaction[] => {
  const pending = (t: Transaction) => t.pending && t.id.startsWith(IMPORTED_ID_PREFIX);
  const accounts = new Set(full.transactions.filter(pending).map((t) => t.accountId));
  const reach = addDays(from, -POST_DAYS);
  return [...accounts].flatMap((id) => {
    const rows = full.transactions.filter(
      (t) =>
        t.accountId === id &&
        (t.id.startsWith(BANK_ID_PREFIX) || t.id.startsWith(IMPORTED_ID_PREFIX)),
    );
    const bank = rows
      .filter((t) => t.id.startsWith(BANK_ID_PREFIX))
      .sort((a, b) => a.date.localeCompare(b.date));
    const needed = new Set([
      ...[bank[0], bank.findLast((t) => t.date < from)].flatMap((t) => t ?? []),
      ...chains(rows)
        .filter((chain) => chain.some(pending) || (chain.at(-1)?.date ?? "") >= reach)
        .flat(),
    ]);
    return [...needed].filter((t) => t.date < from);
  });
};
