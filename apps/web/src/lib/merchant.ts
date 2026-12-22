import {
  type Category,
  type Snapshot as CoreSnapshot,
  type Transaction as CoreTransaction,
  cleanMerchant,
  type DuplicatePair,
  type DuplicateSide,
  isNeverPosted,
  venmoRow,
} from "@finances/core";
import { sortCategories } from "../screens/categories/model.ts";

declare const merchantBrand: unique symbol;

export interface Merchant {
  readonly [merchantBrand]: "merchant";
}

export type Transaction = Omit<CoreTransaction, "merchant"> & { merchant: Merchant };

export type Snapshot = Omit<CoreSnapshot, "transactions"> & { transactions: Transaction[] };

export const brandSnapshot = (snapshot: CoreSnapshot): Snapshot => snapshot as unknown as Snapshot;

export const brandTransactions = (list: CoreTransaction[]): Transaction[] =>
  list as unknown as Transaction[];

export const coreTransactions = (list: Transaction[]): CoreTransaction[] =>
  list as unknown as CoreTransaction[];

export const coreSnapshot = (snapshot: Snapshot): CoreSnapshot =>
  snapshot as unknown as CoreSnapshot;

export const coreTransaction = (tx: Transaction): CoreTransaction =>
  tx as unknown as CoreTransaction;

export const neverPosted = (snapshot: Snapshot, tx: Transaction): boolean =>
  isNeverPosted(coreSnapshot(snapshot), coreTransaction(tx));

export const asMerchant = (text: string): Merchant => text as unknown as Merchant;

export const merchantKey = (merchant: Merchant): string => merchant as unknown as string;

export const sourceKey = (tx: Transaction): string => tx.sourceMerchant ?? merchantKey(tx.merchant);

export const renamedTo = (tx: Transaction, name: string): Transaction => {
  const { sourceMerchant: _, ...rest } = tx;
  const source = sourceKey(tx);
  return {
    ...rest,
    merchant: asMerchant(name),
    ...(name === source ? {} : { sourceMerchant: source }),
  };
};

export const initials = (name: string): string => {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter((w) => /[a-z0-9]/i.test(w))
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "");
  return letters.join("") || "?";
};

export const filterCategories = (categories: Category[], text: string): Category[] => {
  const q = text.trim().toLowerCase();
  const matches = sortCategories(categories).filter(
    (c) => !c.disabled && (!q || `${c.name} ${c.group}`.toLowerCase().includes(q)),
  );
  const starts = (c: Category) => (c.name.toLowerCase().startsWith(q) ? 0 : 1);
  return q ? matches.sort((a, b) => starts(a) - starts(b)) : matches;
};

export interface RowTitle {
  title: string;
  memo: string | null;
  venmo: boolean;
}

export const rowTitle = (
  tx: { merchant: Merchant; rawDescription: string; notes?: string },
  institution = "",
): RowTitle => {
  const merchant = merchantKey(tx.merchant);
  const row = venmoRow({ ...tx, merchant }, institution);
  return row
    ? { title: row.person, memo: row.memo, venmo: true }
    : { title: cleanMerchant(merchant), memo: null, venmo: false };
};

export const displayName = (
  tx: { merchant: Merchant; rawDescription: string; notes?: string; accountId: string },
  accounts: { id: string; institution?: string }[],
): string => rowTitle(tx, accounts.find((a) => a.id === tx.accountId)?.institution).title;

export const sideTitle = (side: DuplicateSide): string => cleanMerchant(side.merchant);

export const sidesDiffer = ({ keep, remove }: DuplicatePair): boolean =>
  keep.date !== remove.date || sideTitle(keep) !== sideTitle(remove);
