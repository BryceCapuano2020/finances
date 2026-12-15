import { expenseTransactions } from "../budget/spend.ts";
import { categoryRuleId } from "../categorize/source.ts";
import { addDays, monthOf } from "../dates.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { findTransferPairs } from "../flows/pairs.ts";
import { bigRefunds } from "../flows/refunds.ts";
import { inReviewQueue } from "./membership.ts";
import { type PaybackMatch, paybackMatch, personFor } from "./payback.ts";

export interface ReviewItem {
  transaction: Transaction;
  kind: "review" | "refund" | "payback";
  suggestions: string[];
  match?: PaybackMatch;
  group?: string;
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

const incomeCategories = (snapshot: Snapshot): string[] =>
  snapshot.categories.filter((c) => c.kind === "income" && !c.disabled).map((c) => c.id);

const spreadAcrossGroups = (snapshot: Snapshot, popular: string[]): string[] => {
  const rank = (id: string) => {
    const at = popular.indexOf(id);
    return at < 0 ? popular.length : at;
  };
  const flexible = snapshot.categories
    .filter((c) => c.kind === "expense" && c.variability === "flexible" && !c.disabled)
    .sort((a, b) => rank(a.id) - rank(b.id));
  const leaders = new Map<string, string>();
  for (const c of flexible) if (!leaders.has(c.group)) leaders.set(c.group, c.id);
  return [...new Set([...popular.slice(0, 1), ...leaders.values(), ...popular])];
};

const suggestionsFor = (snapshot: Snapshot, t: Transaction, popular: string[]): string[] => {
  const merchant = normalize(t.merchant);
  const counts = new Map<string, number>();
  for (const other of snapshot.transactions) {
    if (other.id === t.id || !other.categoryId || normalize(other.merchant) !== merchant) continue;
    counts.set(other.categoryId, (counts.get(other.categoryId) ?? 0) + 1);
  }
  const fallback =
    t.amountCents > 0
      ? [...incomeCategories(snapshot), ...popular]
      : spreadAcrossGroups(snapshot, popular);
  const picks = [...(t.categoryId ? [t.categoryId] : []), ...ranked(counts), ...fallback];
  return [...new Set(picks)].slice(0, MAX_SUGGESTIONS);
};

const windowStart = (snapshot: Snapshot): string => addDays(snapshot.asOf, -WINDOW_DAYS);

const heldCredits = (snapshot: Snapshot): Transaction[] => {
  const since = windowStart(snapshot);
  const months = new Set(
    snapshot.transactions.filter((t) => t.date >= since).map((t) => monthOf(t.date)),
  );
  const held = new Set([...months].flatMap((month) => bigRefunds(snapshot, month)));
  const linked = new Set((snapshot.paybackLinks ?? []).map((l) => l.paybackId));
  return snapshot.transactions.filter(
    (t) => held.has(t.id) && t.date >= since && !linked.has(t.id),
  );
};

const outOfScope = (snapshot: Snapshot): Set<string> => {
  const linkedPaybacks = (snapshot.paybackLinks ?? []).map((l) => l.paybackId);
  const incomeIds = new Set(
    snapshot.categories.filter((c) => c.kind === "income").map((c) => c.id),
  );
  const skipped = new Set([
    ...findTransferPairs(snapshot).flatMap((p) => [p.outId, p.inId]),
    ...linkedPaybacks,
  ]);
  for (const t of snapshot.transactions)
    if (t.categoryId && incomeIds.has(t.categoryId)) skipped.add(t.id);
  return skipped;
};

const groupPeople = (
  rows: Transaction[],
  people: (t: Transaction) => string | null,
): Transaction[] => {
  const first = new Map<string, number>();
  rows.forEach((t, i) => {
    const key = people(t)?.toLowerCase();
    if (key && !first.has(key)) first.set(key, i);
  });
  const slot = (t: Transaction, i: number) => first.get(people(t)?.toLowerCase() ?? "") ?? i;
  return rows
    .map((t, i) => ({ t, at: slot(t, i), i }))
    .sort((a, b) => a.at - b.at || a.i - b.i)
    .map((x) => x.t);
};

const groupOf = (
  person: string | null,
  rows: Transaction[],
  people: (t: Transaction) => string | null,
): { group?: string } => {
  const key = person?.toLowerCase();
  return key && rows.filter((t) => people(t)?.toLowerCase() === key).length > 1
    ? { group: key }
    : {};
};

export const reviewQueue = (snapshot: Snapshot): ReviewItem[] => {
  const refunds = heldCredits(snapshot)
    .filter((t) => t.countAsSpending === undefined)
    .sort(newestFirst);
  const taken = new Set(refunds.map((t) => t.id));
  const skipped = outOfScope(snapshot);
  const popular = popularCategories(snapshot);
  const reviews = snapshot.transactions
    .filter(
      (t) =>
        !taken.has(t.id) &&
        !skipped.has(t.id) &&
        inReviewQueue(t, categoryRuleId(snapshot.rules, t) !== null),
    )
    .sort(newestFirst);
  const item = (transaction: Transaction, kind: ReviewItem["kind"]): ReviewItem => {
    const match = kind === "review" ? paybackMatch(snapshot, transaction) : null;
    return {
      transaction,
      kind: match ? "payback" : kind,
      suggestions: suggestionsFor(snapshot, transaction, popular),
      ...(match ? { match } : {}),
    };
  };
  const institutions = new Map(snapshot.accounts.map((a) => [a.id, a.institution]));
  const people = (t: Transaction): string | null =>
    t.amountCents > 0 ? personFor(t, institutions.get(t.accountId) ?? "") : null;
  const grouped = groupPeople(reviews, people);
  return [
    ...refunds.map((t) => item(t, "refund")),
    ...grouped.map((t) => ({ ...item(t, "review"), ...groupOf(people(t), grouped, people) })),
  ];
};
