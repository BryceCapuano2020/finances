import { addDays, type IsoDate, type TransactionQuery } from "@finances/core";

export const OLDER_PAGE = 500;
const ALL_HISTORY_FROM = "2000-01-01";

export interface PageCursor {
  date: IsoDate;
  id: string;
}

export type Pair = [string, string | number | boolean | undefined];

const each = (key: string, values: readonly string[] = []): Pair[] =>
  values.map((value) => [key, value]);

export const filterPairs = (query: TransactionQuery): Pair[] => [
  ["text", query.text?.trim() || undefined],
  ...each("accountId", query.accountIds),
  ...each("categoryId", query.categoryIds),
  ...each("tagId", query.tagIds),
  ...each("merchant", query.merchants),
  ...each("exceptAccountId", query.exceptAccountIds),
  ...each("exceptCategoryId", query.exceptCategoryIds),
  ...each("exceptTagId", query.exceptTagIds),
  ...each("exceptMerchant", query.exceptMerchants),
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
