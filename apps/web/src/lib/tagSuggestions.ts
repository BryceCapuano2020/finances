import { normalizeTagName, type Tag } from "@finances/core";
import { nearText } from "./fuzzy.ts";

export type TagOption =
  | { kind: "tag"; id: string; name: string }
  | { kind: "create"; name: string };

const MAX_TAGS = 6;

export const tagOptions = (tags: Tag[], onRow: string[], text: string): TagOption[] => {
  const name = normalizeTagName(text);
  if (!name) return [];
  const query = name.toLowerCase();
  const matches: TagOption[] = tags
    .filter((t) => !onRow.includes(t.id))
    .filter((t) => t.name.toLowerCase().includes(query) || nearText(query, t.name))
    .slice(0, MAX_TAGS)
    .map((t) => ({ kind: "tag", id: t.id, name: t.name }));
  const exists = tags.some((t) => t.name.toLowerCase() === query);
  return exists ? matches : [...matches, { kind: "create", name }];
};
