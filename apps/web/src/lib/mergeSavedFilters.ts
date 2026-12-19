import type { SavedFilter } from "@finances/core";

/**
 * Combines a late server list with what the person did while it was loading.
 * `asked` is the list when the request began and `now` is the list on screen at the end.
 * Filters added since then stay, filters removed since then stay removed, and the server
 * decides the rest.
 */
export const mergeSavedFilters = (
  server: SavedFilter[],
  asked: SavedFilter[],
  now: SavedFilter[],
): SavedFilter[] => {
  if (asked === now) return server;
  const askedIds = new Set(asked.map((f) => f.id));
  const nowIds = new Set(now.map((f) => f.id));
  const serverIds = new Set(server.map((f) => f.id));
  const kept = server.filter((f) => !askedIds.has(f.id) || nowIds.has(f.id));
  const added = now.filter((f) => !askedIds.has(f.id) && !serverIds.has(f.id));
  return [...kept, ...added];
};
