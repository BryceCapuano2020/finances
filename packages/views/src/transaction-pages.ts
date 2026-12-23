import { addDays, type IsoDate, type TransactionQuery } from "@finances/core";

export const OLDER_PAGE = 500;
const ALL_HISTORY_FROM = "2000-01-01";

export interface PageCursor {
  date: IsoDate;
  id: string;
}

export const olderPath = (
  query: TransactionQuery,
  loadedFrom: IsoDate,
  after?: PageCursor,
): string | null => {
  const from = query.from ?? ALL_HISTORY_FROM;
  const lastUnloaded = addDays(loadedFrom, -1);
  const to = query.to && query.to < lastUnloaded ? query.to : lastUnloaded;
  if (from > to) return null;
  const pairs: [string, string | number | boolean | undefined][] = [
    ["text", query.text?.trim() || undefined],
    ...(query.accountIds ?? []).map((id): [string, string] => ["accountId", id]),
    ...(query.categoryIds ?? []).map((id): [string, string] => ["categoryId", id]),
    ...(query.tagIds ?? []).map((id): [string, string] => ["tagId", id]),
    ["reviewed", query.reviewed],
    ["direction", query.direction],
    ["from", from],
    ["to", to],
    ["limit", OLDER_PAGE],
    ["before", after ? `${after.date}|${after.id}` : undefined],
  ];
  const search = pairs
    .flatMap(([key, value]) =>
      value === undefined ? [] : [`${key}=${encodeURIComponent(value)}`],
    )
    .join("&");
  return `api/transactions?${search}`;
};
