import type { Insight, SavedFilter, Snapshot, TransactionQuery } from "@finances/core";
import { type Change, request, serverId } from "./change.ts";
import type { Apply, World } from "./world.ts";

export type Lists = Snapshot & { savedFilters?: SavedFilter[]; insights?: Insight[] };

export const LIST_NAMES = ["savedFilters", "insights"] as const;

const filters = (world: World): SavedFilter[] => (world.snapshot as Lists).savedFilters ?? [];

const withFilters =
  (change: (all: SavedFilter[]) => SavedFilter[]): Apply =>
  (s) =>
    ({ ...s, savedFilters: change((s as Lists).savedFilters ?? []) }) as Lists;

export const saveFilterChange = (
  name: string,
  query: TransactionQuery,
  localId: string,
  at?: number,
): Change => {
  const add = (id: string) =>
    withFilters((all) => {
      const others = all.filter((f) => f.id !== localId && f.id !== id);
      return others.toSpliced(at ?? others.length, 0, { id, name, query });
    });
  return {
    label: null,
    apply: add(localId),
    requests: [request("POST", "api/saved-filters", { name, query })],
    settle: ([reply]) => add(serverId(reply, localId)),
  };
};

export const deleteFilterChange = (world: World, id: string, localId: string): Change => {
  const at = filters(world).findIndex((f) => f.id === id);
  const gone = filters(world)[at];
  if (!gone) throw new Error("Filter not found");
  return {
    label: `Deleted ${gone.name}`,
    apply: withFilters((all) => all.filter((f) => f.id !== id)),
    requests: [request("DELETE", `api/saved-filters/${id}`)],
    undo: () => saveFilterChange(gone.name, gone.query, `${localId}-back`, at),
  };
};

export const dismissInsightChange = (world: World, key: string): Change => {
  const insight = (world.snapshot as Lists).insights?.find((i) => i.key === key);
  if (!insight) throw new Error("Insight not found");
  return {
    label: `Dismissed ${insight.label ?? insight.title}`,
    apply: (s) =>
      ({ ...s, insights: (s as Lists).insights?.filter((i) => i.key !== key) ?? [] }) as Lists,
    requests: [request("POST", `api/insights/${encodeURIComponent(key)}/dismiss`)],
  };
};
