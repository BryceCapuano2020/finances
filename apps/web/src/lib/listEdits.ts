import { useEffect } from "react";
import type { TxPatch } from "./transactionPatch.ts";

const EVENT = "transactions-edited";

interface ListEdit {
  ids: string[];
  patch: TxPatch;
}

export const announceListEdit = (edit?: ListEdit): void => {
  window.dispatchEvent(new CustomEvent<ListEdit | undefined>(EVENT, { detail: edit }));
};

export const useListEdits = (onEdit: (edit?: ListEdit) => void): void => {
  useEffect(() => {
    const handle = (e: Event) => onEdit((e as CustomEvent<ListEdit | undefined>).detail);
    window.addEventListener(EVENT, handle);
    return () => window.removeEventListener(EVENT, handle);
  }, [onEdit]);
};
