import type { Detector } from "../domain.ts";

export const GENERIC_MERCHANT_NAMES = ["subscription", "payment", "purchase", "pos", "transaction"];

const MIN_USES = 2;

const normalize = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase();

export const genericMerchants: Detector = (snapshot) => {
  const groups = new Map<string, string[]>();
  for (const t of snapshot.transactions) {
    const name = normalize(t.merchant);
    if (GENERIC_MERCHANT_NAMES.includes(name))
      groups.set(name, [...(groups.get(name) ?? []), t.id]);
  }
  return [...groups]
    .filter(([, ids]) => ids.length >= MIN_USES)
    .map(([name, ids]) => ({
      key: `data_hygiene:generic_merchant:${name}`,
      kind: "data_hygiene",
      severity: "info",
      title: `"${name.charAt(0).toUpperCase()}${name.slice(1)}" is the merchant on ${ids.length} transactions`,
      detail: "A generic name hides who was paid. Add a rule that sets the real merchant.",
      figures: [{ label: "Transactions", value: String(ids.length) }],
      subjectIds: ids,
    }));
};
