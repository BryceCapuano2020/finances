import { type IsoDate, type RecurringStream, streamFor } from "@finances/core";
import { asMerchant, coreTransaction, type Snapshot, type Transaction } from "./merchant.ts";

export const editableMerchant = (tx: Transaction): string => coreTransaction(tx).merchant;

export const rowStream = (streams: RecurringStream[], tx: Transaction) =>
  streamFor(streams, coreTransaction(tx));

export interface TxPatch {
  categoryId?: string | null;
  notes?: string;
  reviewed?: boolean;
  countAsSpending?: boolean;
  merchant?: string;
  date?: IsoDate;
  goalId?: string | null;
}

export const patchRow = (t: Transaction, patch: TxPatch): Transaction => {
  const { merchant, goalId, ...rest } = patch;
  const { goalId: _, ...kept } = t;
  return {
    ...(goalId === null ? kept : t),
    ...rest,
    ...(merchant === undefined ? {} : { merchant: asMerchant(merchant) }),
    ...(typeof goalId === "string" ? { goalId } : {}),
    ...(patch.categoryId === undefined ? {} : { categoryFromUser: true }),
  };
};

export const applyTxPatch = (snapshot: Snapshot, id: string, patch: TxPatch): Snapshot => ({
  ...snapshot,
  transactions: snapshot.transactions.map((t) => (t.id === id ? patchRow(t, patch) : t)),
});

export const sameMerchantIds = (rows: Transaction[], merchant: string, exceptId: string) =>
  rows.filter((t) => t.id !== exceptId && (t.merchant as unknown) === merchant).map((t) => t.id);

export const renameIn = (rows: Transaction[], ids: string[], merchant: string): Transaction[] => {
  const picked = new Set(ids);
  return rows.map((t) => (picked.has(t.id) ? { ...t, merchant: asMerchant(merchant) } : t));
};

export const renameRows = (snapshot: Snapshot, ids: string[], merchant: string): Snapshot => ({
  ...snapshot,
  transactions: renameIn(snapshot.transactions, ids, merchant),
});

export const setStreamRejected = (snapshot: Snapshot, id: string, rejected: boolean): Snapshot => ({
  ...snapshot,
  recurring: snapshot.recurring.map((s) => {
    if (s.id !== id) return s;
    const { rejected: _, ...rest } = s;
    return rejected ? { ...rest, rejected } : rest;
  }),
});
