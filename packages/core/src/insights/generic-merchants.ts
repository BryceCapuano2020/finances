import type { Snapshot } from "../domain.ts";

const GENERIC_MERCHANT_NAMES = ["subscription", "payment", "purchase", "pos", "transaction"];

const MIN_USES = 2;

const normalize = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase();

export const genericMerchantGroups = (snapshot: Snapshot): string[][] => {
  const groups = new Map<string, string[]>();
  for (const t of snapshot.transactions) {
    const name = normalize(t.merchant);
    if (t.categoryId === null && GENERIC_MERCHANT_NAMES.includes(name))
      groups.set(name, [...(groups.get(name) ?? []), t.id]);
  }
  return [...groups.values()].filter((ids) => ids.length >= MIN_USES);
};
