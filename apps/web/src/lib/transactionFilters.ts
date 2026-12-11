import type { Category, Transaction } from "@finances/core";
import { dollarsToCents } from "./moneyInput.ts";

export interface TransactionFilters {
  query: string;
  accountId: string;
  categoryId: string;
  onlyReview: boolean;
}

export const NO_CATEGORY = "none";

export const filterTransactions = (
  transactions: Transaction[],
  filters: TransactionFilters,
  categories: Category[],
): Transaction[] => {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const q = filters.query.trim().toLowerCase();
  const cents = dollarsToCents(q);
  return transactions.filter(
    (t) =>
      (!filters.onlyReview || !t.reviewed) &&
      (!filters.accountId || t.accountId === filters.accountId) &&
      (!filters.categoryId ||
        (filters.categoryId === NO_CATEGORY
          ? t.categoryId === null
          : t.categoryId === filters.categoryId)) &&
      (!q ||
        (cents !== null && Math.abs(t.amountCents) === cents) ||
        `${t.merchant} ${t.notes} ${names.get(t.categoryId ?? "") ?? ""}`
          .toLowerCase()
          .includes(q)),
  );
};

export const neighborId = (ids: string[], current: string | null, delta: 1 | -1): string | null => {
  if (ids.length === 0) return null;
  const at = current === null ? -1 : ids.indexOf(current);
  if (at < 0) return delta === 1 ? (ids[0] ?? null) : (ids.at(-1) ?? null);
  return ids[Math.min(ids.length - 1, Math.max(0, at + delta))] ?? null;
};
