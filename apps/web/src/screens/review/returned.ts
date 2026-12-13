import type { ReviewItem } from "./contract.ts";

export const returned = (items: ReviewItem[], fresh: ReviewItem[]): ReviewItem[] => {
  const known = new Set(items.map((i) => i.transaction.id));
  return fresh.filter((f) => !known.has(f.transaction.id));
};
