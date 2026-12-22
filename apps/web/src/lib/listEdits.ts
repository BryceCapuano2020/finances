import { useEffect } from "react";
import type { TxPatch } from "./transactionPatch.ts";

const EVENT = "transactions-edited";

export interface ListEdit {
  id: string;
  patch: TxPatch;
  /** A delete was saved: a list holding its own copy drops the row. */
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
