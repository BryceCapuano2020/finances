import type { ReviewItem, Transaction } from "@finances/core";

type Held = Pick<ReviewItem, "kind"> & { transaction: Pick<Transaction, "id"> };

export const returned = <T extends Held>(items: T[], fresh: T[]): T[] => {
  const known = new Map(items.map((i) => [i.transaction.id, i.kind]));
  return fresh.filter((f) => known.get(f.transaction.id) !== f.kind);
};

export const withReturned = <T extends Held>(items: T[], back: T[]): T[] => {
  const byId = new Map(back.map((b) => [b.transaction.id, b]));
  const held = new Set(items.map((i) => i.transaction.id));
  return [
    ...items.map((i) => byId.get(i.transaction.id) ?? i),
    ...back.filter((b) => !held.has(b.transaction.id)),
  ];
};
