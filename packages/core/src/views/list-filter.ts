import type { Category, Transaction, TransactionQuery } from "../domain.ts";
import { searchAmountRange } from "../money.ts";

type Listed = Pick<
  Transaction,
  | "id"
  | "date"
  | "amountCents"
  | "reviewed"
  | "accountId"
  | "categoryId"
  | "tagIds"
  | "notes"
  | "splits"
> & { merchant: unknown; sourceMerchant?: string; rawDescription?: string };

export interface FilterExtras<T> {
  bankText?: boolean;
  titleOf?: (t: T) => string;
  reviewQueueIds?: ReadonlySet<string>;
}

export interface BankHit {
  before: string;
  match: string;
  after: string;
}

const LEAD = 12;

export const WORD_BREAKS = [..." \t\n*#-/\\.:,;&_@+=|()[]<>'\"!?"];
const AT_WORD_START = `(?<=^|[${WORD_BREAKS.join("").replace(/[\\\][\-^]/g, "\\$&")}])`;

export const foldCase = (text: string): string => text.toLowerCase().replaceAll("ς", "σ");

const has = (list: string[] | undefined, value: string): boolean =>
  !list || list.length === 0 || list.includes(value);

const picked = (only: string[] | undefined, except: string[] | undefined, value: string): boolean =>
  has(only, value) && !except?.includes(value);

export const wantedCategoryIds = (
  { categoryIds, exceptCategoryIds }: TransactionQuery,
  categories: readonly Category[],
): string[] | undefined =>
  exceptCategoryIds?.length
    ? (categoryIds?.length ? categoryIds : [...categories.map((c) => c.id), ""]).filter(
        (id) => !exceptCategoryIds.includes(id),
      )
    : categoryIds;

export const merchantNames = (rows: readonly Transaction[]): string[] =>
  [...new Set(rows.map((t) => String(t.merchant)).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );

const partCategoryIds = (t: Listed): string[] =>
  t.splits?.length ? t.splits.map((line) => line.categoryId ?? "") : [t.categoryId ?? ""];

const sizes = (t: Listed): number[] =>
  [t.amountCents, ...(t.splits ?? []).map((line) => line.amountCents)].map(Math.abs);

const textSearch = <T extends Listed>(
  text: string,
  categories: Category[],
  titleOf: FilterExtras<T>["titleOf"],
) => {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const amount = searchAmountRange(text);
  const shown = (t: T) => {
    const own = `${String(t.merchant)} ${t.sourceMerchant ?? ""} ${titleOf?.(t) ?? ""} ${t.notes}`;
    return (
      (amount !== null && sizes(t).some((size) => size >= amount.min && size <= amount.max)) ||
      partCategoryIds(t).some((id) => foldCase(`${own} ${names.get(id) ?? ""}`).includes(text))
    );
  };
  const inBank = bankSnippet(text);
  return { shown, inBank: (t: T) => inBank(t.rawDescription) };
};

const searchText = (text: string | undefined) => foldCase(text?.trim() ?? "");

export const bankSnippet = (query: string | undefined) => {
  const text = searchText(query);
  const pattern =
    text && searchAmountRange(text) === null
      ? new RegExp(AT_WORD_START + text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "iu")
      : null;
  return (raw = ""): BankHit | undefined => {
    const found = pattern?.exec(raw);
    if (!found) return;
    const from = Math.max(0, found.index - LEAD);
    return {
      before: from ? `…${raw.slice(from, found.index).trimStart()}` : raw.slice(0, found.index),
      match: found[0],
      after: raw.slice(found.index + found[0].length),
    };
  };
};

export const bankHits = <T extends Listed>(
  transactions: T[],
  query: string | undefined,
  categories: Category[],
  extras: FilterExtras<T> = {},
): Map<string, BankHit> => {
  const text = searchText(query);
  const hits = new Map<string, BankHit>();
  if (!text) return hits;
  const { shown, inBank } = textSearch(text, categories, extras.titleOf);
  for (const t of transactions) {
    const hit = inBank(t);
    if (hit && !shown(t)) hits.set(t.id, hit);
  }
  return hits;
};

export const filterTransactions = <T extends Listed>(
  transactions: T[],
  q: TransactionQuery,
  categories: Category[],
  extras: FilterExtras<T> = {},
): T[] => {
  const transferCategories = new Set(
    categories.filter((c) => c.kind === "transfer").map((c) => c.id),
  );
  const text = searchText(q.text);
  const { shown, inBank } = textSearch(text, categories, extras.titleOf);
  const { minCents = 0, maxCents = Number.POSITIVE_INFINITY } = q;
  return transactions.filter((t) => {
    return (
      (q.reviewed === undefined || t.reviewed === q.reviewed) &&
      (q.reviewed !== false || !extras.reviewQueueIds || extras.reviewQueueIds.has(t.id)) &&
      picked(q.accountIds, q.exceptAccountIds, t.accountId) &&
      partCategoryIds(t).some((id) => picked(q.categoryIds, q.exceptCategoryIds, id)) &&
      picked(q.merchants, q.exceptMerchants, String(t.merchant)) &&
      (!q.tagIds?.length || q.tagIds.some((id) => t.tagIds?.includes(id))) &&
      !q.exceptTagIds?.some((id) => t.tagIds?.includes(id)) &&
      sizes(t).some((size) => size >= minCents && size <= maxCents) &&
      (q.direction === undefined ||
        (partCategoryIds(t).some((id) => !transferCategories.has(id)) &&
          (q.direction === "in" ? t.amountCents > 0 : t.amountCents < 0))) &&
      (!q.from || t.date >= q.from) &&
      (!q.to || t.date <= q.to) &&
      (!text || shown(t) || (extras.bankText !== false && inBank(t) !== undefined))
    );
  });
};
