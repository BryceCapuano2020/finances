import type { Category, Transaction, TransactionQuery } from "../domain.ts";
import { searchAmountRange } from "../money.ts";

type Listed = Pick<
  Transaction,
  "id" | "date" | "amountCents" | "reviewed" | "accountId" | "categoryId" | "tagIds" | "notes"
> & { merchant: unknown; sourceMerchant?: string };

export interface FilterExtras<T> {
  titleOf?: (t: T) => string;
  reviewQueueIds?: ReadonlySet<string>;
}

const has = (list: string[] | undefined, value: string): boolean =>
  !list || list.length === 0 || list.includes(value);

export const filterTransactions = <T extends Listed>(
  transactions: T[],
  q: TransactionQuery,
  categories: Category[],
  extras: FilterExtras<T> = {},
): T[] => {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const transferCategories = new Set(
    categories.filter((c) => c.kind === "transfer").map((c) => c.id),
  );
  const text = q.text?.trim().toLowerCase() ?? "";
  const amount = searchAmountRange(text);
  return transactions.filter((t) => {
    const size = Math.abs(t.amountCents);
    return (
      (q.reviewed === undefined || t.reviewed === q.reviewed) &&
      (q.reviewed !== false || !extras.reviewQueueIds || extras.reviewQueueIds.has(t.id)) &&
      has(q.accountIds, t.accountId) &&
      has(q.categoryIds, t.categoryId ?? "") &&
      (!q.tagIds?.length || q.tagIds.some((id) => t.tagIds?.includes(id))) &&
      (q.minCents === undefined || size >= q.minCents) &&
      (q.maxCents === undefined || size <= q.maxCents) &&
      (q.direction === undefined ||
        (!transferCategories.has(t.categoryId ?? "") &&
          (q.direction === "in" ? t.amountCents > 0 : t.amountCents < 0))) &&
      (!q.from || t.date >= q.from) &&
      (!q.to || t.date <= q.to) &&
      (!text ||
        (amount !== null && size >= amount.min && size <= amount.max) ||
        `${String(t.merchant)} ${t.sourceMerchant ?? ""} ${extras.titleOf?.(t) ?? ""} ${t.notes} ${names.get(t.categoryId ?? "") ?? ""}`
          .toLowerCase()
          .includes(text))
    );
  });
};
