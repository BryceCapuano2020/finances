import type { Snapshot } from "./merchant.ts";

export interface TxPatch {
  categoryId?: string | null;
  notes?: string;
  reviewed?: boolean;
}

export const applyTxPatch = (snapshot: Snapshot, id: string, patch: TxPatch): Snapshot => ({
  ...snapshot,
  transactions: snapshot.transactions.map((t) =>
    t.id === id
      ? {
          ...t,
          ...patch,
          ...(patch.categoryId === undefined ? {} : { categoryFromUser: true }),
        }
      : t,
  ),
});
