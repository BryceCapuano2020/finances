import { type Category, searchAmountCents, type TransactionQuery } from "@finances/core";
import { merchantKey, type Transaction } from "./merchant.ts";

const has = (list: string[] | undefined, value: string): boolean =>
  !list || list.length === 0 || list.includes(value);

export const isEmptyQuery = (q: TransactionQuery): boolean =>
  !q.text?.trim() &&
  !q.accountIds?.length &&
  !q.categoryIds?.length &&
  !q.tagIds?.length &&
  q.minCents === undefined &&
  q.maxCents === undefined &&
  !q.from &&
  !q.to &&
  q.reviewed === undefined &&
  q.direction === undefined;

export const queryParams = (q: TransactionQuery): URLSearchParams => {
  const p = new URLSearchParams();
  const text = q.text?.trim();
  if (text) p.set("text", text);
  for (const id of q.accountIds ?? []) p.append("accountId", id);
  for (const id of q.categoryIds ?? []) p.append("categoryId", id);
  for (const id of q.tagIds ?? []) p.append("tagId", id);
  if (q.minCents !== undefined) p.set("minCents", String(q.minCents));
  if (q.maxCents !== undefined) p.set("maxCents", String(q.maxCents));
  if (q.from) p.set("from", q.from);
  if (q.to) p.set("to", q.to);
  if (q.reviewed !== undefined) p.set("reviewed", String(q.reviewed));
  if (q.direction) p.set("direction", q.direction);
  return p;
};

export const filterTransactions = (
  transactions: Transaction[],
  q: TransactionQuery,
  categories: Category[],
): Transaction[] => {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const text = q.text?.trim().toLowerCase() ?? "";
  const cents = searchAmountCents(text);
  return transactions.filter((t) => {
    const size = Math.abs(t.amountCents);
    return (
      (q.reviewed === undefined || t.reviewed === q.reviewed) &&
      has(q.accountIds, t.accountId) &&
      has(q.categoryIds, t.categoryId ?? "") &&
      (!q.tagIds?.length || q.tagIds.some((id) => t.tagIds?.includes(id))) &&
      (q.minCents === undefined || size >= q.minCents) &&
      (q.maxCents === undefined || size <= q.maxCents) &&
      (q.direction === undefined ||
        (q.direction === "in" ? t.amountCents > 0 : t.amountCents < 0)) &&
      (!q.from || t.date >= q.from) &&
      (!q.to || t.date <= q.to) &&
      (!text ||
        (cents !== null && size === cents) ||
        `${merchantKey(t.merchant)} ${t.notes} ${names.get(t.categoryId ?? "") ?? ""}`
          .toLowerCase()
          .includes(text))
    );
  });
};

export const neighborId = (ids: string[], current: string | null, delta: 1 | -1): string | null => {
  if (ids.length === 0) return null;
  const at = current === null ? -1 : ids.indexOf(current);
  if (at < 0) return delta === 1 ? (ids[0] ?? null) : (ids.at(-1) ?? null);
  return ids[Math.min(ids.length - 1, Math.max(0, at + delta))] ?? null;
};
