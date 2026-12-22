import {
  type Category,
  searchAmountRange,
  type TransactionQuery,
  withoutPostedPending,
} from "@finances/core";
import { coreTransaction, merchantKey, type Transaction } from "./merchant.ts";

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

export interface FilterExtras {
  titleOf?: (t: Transaction) => string;
  reviewQueueIds?: ReadonlySet<string>;
}

export const sameQuery = (a: TransactionQuery, b: TransactionQuery): boolean =>
  queryParams(a).toString() === queryParams(b).toString();

const LISTS = ["accountIds", "categoryIds", "tagIds"] as const;
const SCALARS = [
  "text",
  "minCents",
  "maxCents",
  "from",
  "to",
  "reviewed",
  "direction",
  "unmatched",
] as const;

/** What applying a saved filter changed, so only that can be taken back. */
export interface SavedUndo {
  scalars: Partial<Record<(typeof SCALARS)[number], { before: unknown; set: unknown }>>;
  ids: Partial<Record<(typeof LISTS)[number], string[]>>;
}

/** Adds a saved filter's conditions to the query, keeps the rest, and notes what it changed. */
export const mergeQuery = (
  query: TransactionQuery,
  saved: TransactionQuery,
): { query: TransactionQuery; undo: SavedUndo } => {
  const next: Record<string, unknown> = { ...query };
  const undo: SavedUndo = { scalars: {}, ids: {} };
  for (const key of SCALARS) {
    if (saved[key] === undefined || query[key] === saved[key]) continue;
    undo.scalars[key] = { before: query[key], set: saved[key] };
    next[key] = saved[key];
  }
  for (const key of LISTS) {
    const added = (saved[key] ?? []).filter((id) => !query[key]?.includes(id));
    if (!added.length) continue;
    undo.ids[key] = added;
    next[key] = [...(query[key] ?? []), ...added];
  }
  return { query: next as TransactionQuery, undo };
};

/** Takes back only what applying the saved filter changed. */
export const undoMerge = (query: TransactionQuery, undo: SavedUndo): TransactionQuery => {
  const next: Record<string, unknown> = { ...query };
  for (const [key, change] of Object.entries(undo.scalars)) {
    if (next[key] !== change.set) continue;
    if (change.before === undefined) delete next[key];
    else next[key] = change.before;
  }
  for (const [key, added] of Object.entries(undo.ids)) {
    const ids = ((next[key] as string[] | undefined) ?? []).filter((id) => !added.includes(id));
    if (ids.length) next[key] = ids;
    else delete next[key];
  }
  return next as TransactionQuery;
};

/** True when every condition of the saved filter is already in the query. */
export const containsQuery = (query: TransactionQuery, saved: TransactionQuery): boolean =>
  !isEmptyQuery(saved) &&
  SCALARS.every((key) => saved[key] === undefined || query[key] === saved[key]) &&
  LISTS.every((key) => (saved[key] ?? []).every((id) => query[key]?.includes(id)));

export const knownIdsOnly = (
  q: TransactionQuery,
  known: { accountIds: Set<string>; categoryIds: Set<string>; tagIds: Set<string> },
): TransactionQuery => {
  const keep = (key: "accountIds" | "categoryIds" | "tagIds") => {
    const ids = q[key]?.filter((id) => known[key].has(id));
    return ids?.length ? { [key]: ids } : {};
  };
  const { accountIds, categoryIds, tagIds, ...rest } = q;
  return { ...rest, ...keep("accountIds"), ...keep("categoryIds"), ...keep("tagIds") };
};

export const filterTransactions = (
  transactions: Transaction[],
  q: TransactionQuery,
  categories: Category[],
  extras: FilterExtras = {},
): Transaction[] => {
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
        `${merchantKey(t.merchant)} ${t.sourceMerchant ?? ""} ${extras.titleOf?.(t) ?? ""} ${t.notes} ${names.get(t.categoryId ?? "") ?? ""}`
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

export const withoutPostedTwins = (rows: Transaction[]): Transaction[] => {
  const keep = new Set(withoutPostedPending(rows.map(coreTransaction)).map((t) => t.id));
  return rows.filter((t) => keep.has(t.id));
};
