import type { SavedFilter, TransactionQuery } from "@finances/core";
import { type Params, text, type View } from "./context.ts";
import { containsQuery, isEmptyQuery, mergeQuery, undoMerge } from "./transaction-filters.ts";

const APP_APPLIES: Record<keyof TransactionQuery, boolean> = {
  text: true,
  accountIds: true,
  categoryIds: true,
  tagIds: true,
  minCents: true,
  maxCents: true,
  from: true,
  to: true,
  reviewed: true,
  direction: true,
  unmatched: false,
  merchants: false,
  exceptAccountIds: false,
  exceptCategoryIds: false,
  exceptTagIds: false,
  exceptMerchants: false,
};

export const appQueryKeys = (Object.keys(APP_APPLIES) as (keyof TransactionQuery)[]).filter(
  (key) => APP_APPLIES[key],
);

const canApply = (saved: object): boolean =>
  Object.keys(saved).every((key) => (appQueryKeys as string[]).includes(key));

const choice = (query: TransactionQuery, saved: TransactionQuery) => {
  if (!canApply(saved)) return { on: false, note: "Update the app" };
  const on = containsQuery(query, saved);
  return {
    on,
    query: on ? undoMerge(query, mergeQuery({}, saved).undo) : mergeQuery(query, saved).query,
  };
};

export const savedFilters: View = ({ snapshot }, params: Params = {}) => {
  const all = (snapshot as { savedFilters?: SavedFilter[] }).savedFilters ?? [];
  const query = (params.query ?? {}) as TransactionQuery;
  const name = text(params, "name")?.trim().toLowerCase();
  return {
    canSave: !isEmptyQuery(query),
    problem: name && all.some((f) => f.name.toLowerCase() === name) ? "Name taken" : null,
    filters: all.map((f) => ({ id: f.id, name: f.name, ...choice(query, f.query) })),
  };
};
