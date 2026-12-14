import type { ReviewItem } from "./contract.ts";

export const returned = (items: ReviewItem[], fresh: ReviewItem[]): ReviewItem[] => {
  const known = new Map(items.map((i) => [i.transaction.id, i.kind]));
  return fresh.filter((f) => known.get(f.transaction.id) !== f.kind);
};

export const withReturned = (items: ReviewItem[], back: ReviewItem[]): ReviewItem[] => {
  const byId = new Map(back.map((b) => [b.transaction.id, b]));
  const held = new Set(items.map((i) => i.transaction.id));
  return [
    ...items.map((i) => byId.get(i.transaction.id) ?? i),
    ...back.filter((b) => !held.has(b.transaction.id)),
  ];
};
