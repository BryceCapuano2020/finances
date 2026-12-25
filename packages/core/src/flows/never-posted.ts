import { isTransfer } from "../categorize/category-kind.ts";
import { addDays } from "../dates.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { bankMerchantOf } from "../merchant/source.ts";
import { pairRows } from "../sync/pair-rows.ts";
import { BANK_ID_PREFIX, type MatchableRow } from "../sync/types.ts";
import { perSnapshot } from "./memo.ts";

export const IMPORTED_ID_PREFIX = "monarch:";
export const POST_DAYS = 4;

export const amountGroup = (t: Transaction): string => `${t.accountId}|${t.amountCents}`;

const matchable = (t: Transaction): MatchableRow => ({
  id: t.id,
  date: t.date,
  amount_cents: t.amountCents,
  merchant: bankMerchantOf(t),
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
    ...(snapshot.movedLinkIds ?? []),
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
  const long = new Set(snapshot.serverJudged?.groups);
  const rows = [...snapshot.transactions, ...(snapshot.evidence ?? [])];
  const open = chargesAndRefunds(snapshot, rows).filter(
    (t) => live.has(t.accountId) && !linked.has(t.id),
  );
  const local = open.filter((t) => !long.has(amountGroup(t)));
  const found = new Set(
    [...new Set(local.map((t) => t.accountId))].flatMap((id) =>
      unposted(
        local.filter((t) => t.accountId === id),
        rows.filter((t) => t.accountId === id),
        taken,
      ),
    ),
  );
  const held = new Set(rows.map((t) => t.id));
  const stillOpen = new Map(open.map((t) => [t.id, t]));
  for (const id of snapshot.serverJudged?.unposted ?? []) {
    const row = stillOpen.get(id);
    if (row ? long.has(amountGroup(row)) : !held.has(id)) found.add(id);
  }
  return found;
});

export const neverPostedIds = (snapshot: Snapshot): ReadonlySet<string> =>
  snapshot.unpostedIds ?? judgedIds(snapshot);

export const isNeverPosted = (snapshot: Snapshot, t: Transaction): boolean =>
  neverPostedIds(snapshot).has(t.id);

export const mayNeverPost = waiting;

/** An edit can change an answer only the server can work out, so the app reads it again. */
export const editNeedsReread = (snapshot: { serverJudged?: unknown }): boolean =>
  !!snapshot.serverJudged;

export const pinUnposted = (snapshot: Snapshot): Snapshot =>
  snapshot.evidence || snapshot.transactions.some(waiting)
    ? { ...snapshot, unpostedIds: neverPostedIds(snapshot) }
    : snapshot;
