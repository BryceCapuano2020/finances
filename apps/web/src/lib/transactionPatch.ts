import {
  chargeStream,
  type IsoDate,
  type RecurringStream,
  rescaleLines,
  type SplitLine,
  streamFor,
} from "@finances/core";
import { coreTransaction, renamedTo, type Snapshot, type Transaction } from "./merchant.ts";

export const editableMerchant = (tx: Transaction): string => coreTransaction(tx).merchant;

export const rowStream = (streams: RecurringStream[], tx: Transaction) =>
  streamFor(streams, coreTransaction(tx));

export interface TxPatch {
  categoryId?: string | null;
  notes?: string;
  reviewed?: boolean;
  countAsSpending?: boolean | null;
  categoryFromUser?: boolean;
  merchant?: string;
  date?: IsoDate;
}

export const categoryUndo = (t: Transaction): TxPatch => ({
  categoryId: t.categoryId ?? null,
  categoryFromUser: t.categoryFromUser ?? false,
});

export const patchRow = (t: Transaction, patch: TxPatch): Transaction => {
  const { merchant, countAsSpending, ...rest } = patch;
  const { countAsSpending: _kept, ...without } =
    merchant === undefined ? t : renamedTo(t, merchant);
  const count = countAsSpending === undefined ? t.countAsSpending : countAsSpending;
  return {
    ...without,
    ...(count == null ? {} : { countAsSpending: count }),
    ...rest,
    ...(patch.categoryId === undefined || patch.categoryFromUser !== undefined
      ? {}
      : { categoryFromUser: true }),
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
  return rows.map((t) => (picked.has(t.id) ? renamedTo(t, merchant) : t));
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

export const withChargeStream = (snapshot: Snapshot, tx: Transaction, today: IsoDate): Snapshot => {
  const stream = chargeStream(coreTransaction(tx), today);
  if (!stream) return snapshot;
  return snapshot.recurring.some((s) => s.id === stream.id)
    ? setStreamRejected(snapshot, stream.id, false)
    : { ...snapshot, recurring: [...snapshot.recurring, stream] };
};

export interface LinesEdit {
  lines?: SplitLine[];
  amountCents?: number;
}

export const withLines = (t: Transaction, { lines, amountCents }: LinesEdit): Transaction => {
  const { splits, ...rest } = t;
  const rescaled =
    lines === undefined && amountCents !== undefined && splits
      ? rescaleLines(t.amountCents, amountCents, splits)
      : splits;
  const kept = lines === undefined ? (rescaled ?? undefined) : lines.length ? lines : undefined;
  const dropped = lines === undefined && splits && !kept;
  return {
    ...rest,
    ...(amountCents === undefined ? {} : { amountCents }),
    ...(dropped ? { reviewed: false } : {}),
    ...(kept ? { splits: kept } : {}),
  };
};
