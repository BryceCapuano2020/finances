import { useEffect } from "react";
import type { Transaction } from "./merchant.ts";
import type { TxPatch } from "./transactionPatch.ts";

const EVENT = "transactions-edited";

export interface ListEdit {
  id: string;
  patch: TxPatch & Partial<Pick<Transaction, "tagIds">>;
  removed?: boolean;
}

export const announceListEdits = (edits: ListEdit[]): void => {
  window.dispatchEvent(new CustomEvent<ListEdit[]>(EVENT, { detail: edits }));
};

export const useListEdits = (onEdits: (edits: ListEdit[]) => void): void => {
  useEffect(() => {
    const handle = (e: Event) => onEdits((e as CustomEvent<ListEdit[]>).detail);
    window.addEventListener(EVENT, handle);
    return () => window.removeEventListener(EVENT, handle);
  }, [onEdits]);
};

const BANK_ROWS = "bank-rows-read";

export const announceBankRows = (): void => {
  window.dispatchEvent(new Event(BANK_ROWS));
};

export const useBankRows = (onRows: () => void): void => {
  useEffect(() => {
    window.addEventListener(BANK_ROWS, onRows);
    return () => window.removeEventListener(BANK_ROWS, onRows);
  }, [onRows]);
};
