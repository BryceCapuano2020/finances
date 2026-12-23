import type { SavedFilter, TransactionQuery } from "@finances/core";
import { type Params, text, type View } from "./context.ts";
import { containsQuery, isEmptyQuery, mergeQuery, undoMerge } from "./transaction-filters.ts";

export const savedFilters: View = ({ snapshot }, params: Params = {}) => {
  const all = (snapshot as { savedFilters?: SavedFilter[] }).savedFilters ?? [];
  const query = (params.query ?? {}) as TransactionQuery;
  const name = text(params, "name")?.trim().toLowerCase();
  return {
    canSave: !isEmptyQuery(query),
    problem: name && all.some((f) => f.name.toLowerCase() === name) ? "Name taken" : null,
    filters: all.map((f) => {
      const on = containsQuery(query, f.query);
      return {
        id: f.id,
        name: f.name,
        on,
        query: on
          ? undoMerge(query, mergeQuery({}, f.query).undo)
          : mergeQuery(query, f.query).query,
      };
    }),
  };
};
