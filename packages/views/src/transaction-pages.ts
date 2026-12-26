import { addDays, type IsoDate, type TransactionQuery } from "@finances/core";

export const OLDER_PAGE = 500;
const ALL_HISTORY_FROM = "2000-01-01";

export interface PageCursor {
  date: IsoDate;
  id: string;
}

export type Pair = [string, string | number | boolean | undefined];

export const filterPairs = (query: TransactionQuery): Pair[] => [
  ["text", query.text?.trim() || undefined],
  ...(query.accountIds ?? []).map((id): Pair => ["accountId", id]),
  ...(query.categoryIds ?? []).map((id): Pair => ["categoryId", id]),
  ...(query.tagIds ?? []).map((id): Pair => ["tagId", id]),
  ["reviewed", query.reviewed],
  ["direction", query.direction],
];

export const searchOf = (pairs: Pair[]): string =>
  pairs
    .flatMap(([key, value]) => (value === undefined ? [] : [`${key}=${encodeURIComponent(value)}`]))
    .join("&");

export const olderPath = (
  query: TransactionQuery,
  loadedFrom: IsoDate,
  after?: PageCursor,
): string | null => {
  const from = query.from ?? ALL_HISTORY_FROM;
  const lastUnloaded = addDays(loadedFrom, -1);
  const to = query.to && query.to < lastUnloaded ? query.to : lastUnloaded;
  if (from > to) return null;
  const search = searchOf([
    ...filterPairs(query),
    ["from", from],
    ["to", to],
    ["limit", OLDER_PAGE],
    ["before", after ? `${after.date}|${after.id}` : undefined],
  ]);
  return `api/transactions?${search}`;
};
