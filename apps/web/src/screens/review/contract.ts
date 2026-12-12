import { isExpense, type PaybackLink, type Snapshot, type Transaction } from "@finances/core";
import { postJson } from "../../api.ts";

export type ReviewTransaction = Transaction;

export interface ReviewItem {
  transaction: ReviewTransaction;
  kind: "review" | "payback";
  suggestions: string[];
  link?: PaybackLink;
}

const MAX_SUGGESTIONS = 3;
const MAX_CANDIDATES = 5;
const CANDIDATE_DAYS = 30;
const DAY_MS = 86_400_000;

const isCredit = (snapshot: Snapshot, t: Transaction): boolean => {
  const kind = snapshot.categories.find((c) => c.id === t.categoryId)?.kind;
  return t.amountCents > 0 && kind !== "income" && kind !== "transfer";
};

const topCategories = (snapshot: Snapshot, merchant: string): string[] => {
  const expense = new Set(snapshot.categories.filter(isExpense).map((c) => c.id));
  const counts = new Map<string, number>();
  for (const t of snapshot.transactions) {
    if (!t.categoryId || !expense.has(t.categoryId)) continue;
    const weight = t.merchant === merchant ? 1000 : 1;
    counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + weight);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([id]) => id);
};

export const reviewQueue = (snapshot: Snapshot): ReviewItem[] =>
  snapshot.transactions
    .filter((t) => !t.reviewed)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((transaction): ReviewItem => {
      if (isCredit(snapshot, transaction)) {
        const link = (snapshot.paybackLinks ?? []).find(
          (l) => !l.confirmed && l.paybackId === transaction.id,
        );
        return { transaction, kind: "payback", suggestions: [], ...(link && { link }) };
      }
      const own = transaction.categoryId ? [transaction.categoryId] : [];
      const ranked = [...own, ...topCategories(snapshot, transaction.merchant)];
      return {
        transaction,
        kind: "review",
        suggestions: [...new Set(ranked)].slice(0, MAX_SUGGESTIONS),
      };
    });

export const paybackCandidates = (snapshot: Snapshot, credit: Transaction): Transaction[] => {
  const expense = new Set(snapshot.categories.filter(isExpense).map((c) => c.id));
  const at = Date.parse(`${credit.date}T00:00:00Z`);
  return snapshot.transactions
    .filter((t) => {
      const age = (at - Date.parse(`${t.date}T00:00:00Z`)) / DAY_MS;
      return (
        t.amountCents < 0 &&
        t.categoryId !== null &&
        expense.has(t.categoryId) &&
        age >= 0 &&
        age <= CANDIDATE_DAYS
      );
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_CANDIDATES);
};

export const createPaybackLink = (chargeId: string, paybackId: string): Promise<PaybackLink> =>
  postJson<PaybackLink>("/api/payback-links", { chargeId, paybackId });
