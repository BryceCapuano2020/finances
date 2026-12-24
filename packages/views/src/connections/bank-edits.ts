import type { PlaidItem } from "./item.ts";

export interface BankEdits {
  removed?: string[];
  resumed?: Record<string, string>;
  settled?: Record<string, { how: "saved" | "discarded"; at: string }>;
  merged?: string[];
}

export const bankEdits = (snapshot: object): BankEdits =>
  (snapshot as { bankEdits?: BankEdits }).bankEdits ?? {};

const held = (item: PlaidItem) => item.status === "live" || item.status === "paused";

export const editedItems = (
  items: PlaidItem[],
  { removed = [], resumed = {}, settled = {} }: BankEdits,
): PlaidItem[] =>
  items.flatMap((item): PlaidItem[] => {
    const settle = settled[item.itemId];
    if (removed.includes(item.itemId)) return [];
    if (settle?.how === "discarded" && !held(item)) return [];
    const at = settle?.at ?? resumed[item.itemId];
    if (!at) return [item];
    return [{ ...item, status: "live", waiting: false, matching: false, lastSyncedAt: at }];
  });
