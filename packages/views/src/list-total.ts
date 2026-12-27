import {
  type Cents,
  type ListTotal,
  listTotal,
  type TransactionQuery,
  wantedCategoryIds,
} from "@finances/core";
import type { Params, Prepared } from "./context.ts";
import { inTone } from "./row.ts";
import { isEmptyQuery } from "./transaction-filters.ts";
import { filterPairs, type Pair, searchOf } from "./transaction-pages.ts";

const LABEL = { spent: "Spent", received: "Received" };

export interface ListAsked {
  grouped: boolean;
  whole: boolean;
  without?: readonly string[] | undefined;
}

export const listTotalPath = (
  query: TransactionQuery,
  { grouped, whole, without = [] }: ListAsked,
): string | null => {
  const { reviewed: _, ...narrowing } = query;
  if (isEmptyQuery(narrowing)) return null;
  const search = searchOf([
    ...filterPairs(query),
    ["minCents", query.minCents],
    ["maxCents", query.maxCents],
    ["from", query.from],
    ["to", query.to],
    ["grouped", grouped ? 1 : undefined],
    ["cents", whole ? undefined : 1],
    ...without.map((id): Pair => ["without", id]),
  ]);
  return `api/transactions/total?${search}`;
};

const answerTo = (answered: unknown, path: string): ListTotal | null => {
  const answer = answered as { path?: string; total?: ListTotal | null } | undefined;
  return answer?.path === path ? (answer.total ?? null) : null;
};

export const listTotalFigure = (
  { snapshot, money }: Prepared,
  query: TransactionQuery,
  rows: Parameters<typeof listTotal>[1],
  grouped: boolean,
  { demo, answered, without }: Params,
) => {
  const { whole } = money;
  const path = listTotalPath(query, { grouped, whole, without: without as string[] | undefined });
  if (path === null) return {};
  const categoryIds = wantedCategoryIds(query, snapshot.categories);
  const scope = { categoryIds, direction: query.direction, grouped };
  const total =
    demo === true ? listTotal(snapshot, rows, scope, { whole }) : answerTo(answered, path);
  if (!total) return { listTotalPath: path };
  const figure = (cents: Cents) => ({ text: money.formatNet(cents), tone: inTone(cents < 0) });
  return {
    listTotalPath: path,
    listTotal: { label: LABEL[total.label], amount: figure(total.cents) },
  };
};
