import { paybackTargets } from "../budget/paybacks.ts";
import { expenseTransactions } from "../budget/spend.ts";
import { addDays } from "../dates.ts";
import type { PaybackLink, Snapshot, Transaction } from "../domain.ts";

export interface ReviewItem {
  transaction: Transaction;
  kind: "review" | "payback";
  link?: PaybackLink;
  suggestions: string[];
}

const WINDOW_DAYS = 60;
const MAX_SUGGESTIONS = 3;

const newestFirst = (a: Transaction, b: Transaction): number =>
  b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

const normalize = (text: string): string => text.trim().replace(/\s+/g, " ").toLowerCase();

const ranked = (counts: Map<string, number>): string[] =>
  [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).map(([id]) => id);

const popularCategories = (snapshot: Snapshot): string[] => {
  const counts = new Map<string, number>();
  for (const t of expenseTransactions(snapshot))
    if (t.categoryId) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
  return ranked(counts);
};

const suggestionsFor = (snapshot: Snapshot, t: Transaction, popular: string[]): string[] => {
  const merchant = normalize(t.merchant);
  const counts = new Map<string, number>();
  for (const other of snapshot.transactions) {
    if (other.id === t.id || !other.categoryId || normalize(other.merchant) !== merchant) continue;
    counts.set(other.categoryId, (counts.get(other.categoryId) ?? 0) + 1);
  }
  const picks = [...(t.categoryId ? [t.categoryId] : []), ...ranked(counts), ...popular];
  return [...new Set(picks)].slice(0, MAX_SUGGESTIONS);
};

const windowStart = (snapshot: Snapshot): string => addDays(snapshot.asOf, -WINDOW_DAYS);

const suggestedLinks = (
  snapshot: Snapshot,
): Array<{ transaction: Transaction; link: PaybackLink }> => {
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const since = windowStart(snapshot);
  return (snapshot.paybackLinks ?? []).flatMap((link) => {
    const transaction = byId.get(link.paybackId);
    return !link.confirmed && transaction && !transaction.reviewed && transaction.date >= since
      ? [{ transaction, link }]
      : [];
  });
};

const unlinkedCredits = (snapshot: Snapshot): Transaction[] => {
  const spending = expenseTransactions(snapshot);
  const placed = paybackTargets(spending);
  const linked = new Set((snapshot.paybackLinks ?? []).map((l) => l.paybackId));
  const since = windowStart(snapshot);
  return spending.filter(
    (t) =>
      t.amountCents > 0 &&
      t.date >= since &&
      !linked.has(t.id) &&
      !placed.has(t.id) &&
      paybackCandidates(snapshot, t).some((e) => -e.amountCents >= t.amountCents),
  );
};

export const reviewQueue = (snapshot: Snapshot): ReviewItem[] => {
  const suggested = suggestedLinks(snapshot);
  const paybacks: Array<{ transaction: Transaction; link?: PaybackLink }> = [
    ...suggested,
    ...unlinkedCredits(snapshot).map((transaction) => ({ transaction })),
  ].sort((a, b) => newestFirst(a.transaction, b.transaction));
  const taken = new Set(paybacks.map((p) => p.transaction.id));
  const popular = popularCategories(snapshot);
  const reviews = snapshot.transactions
    .filter((t) => !t.reviewed && !t.pending && !taken.has(t.id))
    .sort(newestFirst);
  const item = (
    transaction: Transaction,
    kind: ReviewItem["kind"],
    link?: PaybackLink,
  ): ReviewItem => ({
    transaction,
    kind,
    suggestions: suggestionsFor(snapshot, transaction, popular),
    ...(link ? { link } : {}),
  });
  return [
    ...paybacks.map((p) => item(p.transaction, "payback", p.link)),
    ...reviews.map((t) => item(t, "review")),
  ];
};

export const paybackCandidates = (snapshot: Snapshot, credit: Transaction): Transaction[] => {
  const since = addDays(credit.date, -WINDOW_DAYS);
  const suggestedId = (snapshot.paybackLinks ?? []).find(
    (l) => !l.confirmed && l.paybackId === credit.id,
  )?.chargeId;
  const suggested = snapshot.transactions.find((t) => t.id === suggestedId);
  const prior = snapshot.transactions
    .filter(
      (t) =>
        !t.pending &&
        t.amountCents < 0 &&
        t.id !== suggestedId &&
        t.categoryId === credit.categoryId &&
        t.date <= credit.date &&
        t.date >= since,
    )
    .sort(newestFirst);
  return suggested ? [suggested, ...prior] : prior;
};
