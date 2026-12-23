import { normalizeTagName, tagNameProblem } from "@finances/core";
import { type Change, request, serverId } from "./change.ts";
import { findRow, mapRows, type World } from "./world.ts";

export const addTag = (world: World, raw: string, localId: string): Change => {
  const name = normalizeTagName(raw);
  const problem = name ? tagNameProblem(name) : "Name the tag";
  if (problem) throw new Error(problem);
  const known = (world.snapshot.tags ?? []).find(
    (t) => t.name.toLowerCase() === name.toLowerCase(),
  );
  if (known) return { label: null, apply: (s) => s, requests: [], id: known.id };
  const add =
    (id: string): Change["apply"] =>
    (s) => ({ ...s, tags: [...(s.tags ?? []).filter((t) => t.id !== id), { id, name }] });
  return {
    label: null,
    apply: add(localId),
    requests: [request("POST", "api/tags", { name })],
    id: localId,
    settle: ([reply]) => add(serverId(reply, localId)),
  };
};

const setTags = (id: string, tagIds: string[]): Change => ({
  label: null,
  apply: mapRows((t) => (t.id === id ? { ...t, tagIds } : t)),
  requests: [request("PUT", `api/transactions/${id}/tags`, { tagIds })],
});

export const tagsChange = (world: World, id: string, tagIds: string[]): Change => {
  const before = findRow(world, id).tagIds ?? [];
  const name = (tag: string) => world.snapshot.tags?.find((t) => t.id === tag)?.name ?? tag;
  const added = tagIds.find((t) => !before.includes(t));
  const removed = before.find((t) => !tagIds.includes(t));
  if (!added && !removed) return { label: null, apply: (s) => s, requests: [] };
  return {
    ...setTags(id, tagIds),
    label: added ? `Tagged #${name(added)}` : `Removed #${name(removed ?? "")}`,
    undo: () => setTags(id, before),
  };
};
