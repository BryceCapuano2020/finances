import { accountRowIds, accountTransactions } from "@finances/core";
import { useCallback } from "react";
import { useData } from "../data.tsx";
import {
  brandTransactions,
  coreSnapshot,
  coreTransactions,
  type Snapshot,
  type Transaction,
} from "../lib/merchant.ts";
import { useListedRows } from "./useListedRows.ts";

export const useAccountRows = (id: string, wanted: number) => {
  const { snapshot, allAccounts } = useData();
  const source = useCallback(
    (rows: Transaction[]) => ({ accounts: allAccounts, transactions: coreTransactions(rows) }),
    [allAccounts],
  );
  const listed = useCallback(
    (from: Snapshot) =>
      brandTransactions(accountTransactions(coreSnapshot(from), id, { accounts: allAccounts })),
    [allAccounts, id],
  );
  const accountIds = accountRowIds(source(snapshot.transactions), id);
  const since = snapshot.older?.starts
    ?.flatMap((s) => (accountIds.includes(s.accountId) ? [s.date] : []))
    .sort()[0];
  return { accountIds, ...useListedRows(listed, since, wanted) };
};
