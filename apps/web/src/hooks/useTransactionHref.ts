import { parentId } from "@finances/core";
import { useData } from "../data.tsx";
import { transactionHref, transactionsHref } from "../lib/hashRoute.ts";

export const useTransactionHref = (): ((id: string) => string) => {
  const { snapshot, loaded } = useData();
  return (id) => {
    const row = parentId(id);
    const older =
      loaded &&
      !loaded.transactions.some((t) => t.id === row) &&
      snapshot.transactions.find((t) => t.id === row);
    return older ? transactionsHref(row, older.date) : transactionHref(id);
  };
};
