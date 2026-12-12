import { paybackTargets } from "../budget/paybacks.ts";
import { addDays } from "../dates.ts";
import type { Snapshot, Transaction } from "../domain.ts";

export interface ReviewItem {
  transaction: Transaction;
  kind: "review" | "payback";
  suggestions: string[];
}

const WINDOW_DAYS = 60;
const MAX_SUGGESTIONS = 3;

const newestFirst = (a: Transaction, b: Transaction): number =>
  b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

const normalize = (text: string): string => text.trim().replace(/\s+/g, " ").toLowerCase();

const suggestionsFor = (snapshot: Snapshot, t: Transaction): string[] => {
  const merchant = normalize(t.merchant);
  const counts = new Map<string, number>();
  for (const other of snapshot.transactions) {
    if (other.id === t.id || !other.categoryId || normalize(other.merchant) !== merchant) continue;
    counts.set(other.categoryId, (counts.get(other.categoryId) ?? 0) + 1);
  }
  const common = [...counts]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([id]) => id)
    .filter((id) => id !== t.categoryId);
  return [...(t.categoryId ? [t.categoryId] : []), ...common].slice(0, MAX_SUGGESTIONS);
};

const unlinkedPaybacks = (snapshot: Snapshot): Transaction[] => {
  const expenseIds = new Set(
    snapshot.categories.filter((c) => c.kind === "expense").map((c) => c.id),
  );
  const targets = paybackTargets(snapshot.transactions.filter((t) => !t.pending));
  const since = addDays(snapshot.asOf, -WINDOW_DAYS);
  return snapshot.transactions.filter(
    (t) =>
      !t.pending &&
      t.amountCents > 0 &&
      t.paybackOf === undefined &&
      t.date >= since &&
      t.categoryId !== null &&
      expenseIds.has(t.categoryId) &&
      !targets.has(t.id),
  );
};

export const reviewQueue = (snapshot: Snapshot): ReviewItem[] => {
  const paybacks = unlinkedPaybacks(snapshot).sort(newestFirst);
  const taken = new Set(paybacks.map((t) => t.id));
  const reviews = snapshot.transactions
    .filter((t) => !t.reviewed && !t.pending && !taken.has(t.id))
    .sort(newestFirst);
  const item = (transaction: Transaction, kind: ReviewItem["kind"]): ReviewItem => ({
    transaction,
    kind,
    suggestions: suggestionsFor(snapshot, transaction),
  });
  return [...paybacks.map((t) => item(t, "payback")), ...reviews.map((t) => item(t, "review"))];
};

export const paybackCandidates = (snapshot: Snapshot, credit: Transaction): Transaction[] => {
  const since = addDays(credit.date, -WINDOW_DAYS);
  return snapshot.transactions
    .filter(
      (t) =>
        !t.pending &&
        t.amountCents < 0 &&
        t.categoryId === credit.categoryId &&
        t.date <= credit.date &&
        t.date >= since,
    )
    .sort(newestFirst);
};
