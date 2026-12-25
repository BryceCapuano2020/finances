import { accountRowIds, accountTransactions } from "@finances/core";
import { useCallback, useMemo, useRef } from "react";
import { useData } from "../data.tsx";
import { useListEdits } from "../lib/listEdits.ts";
import {
  brandTransactions,
  coreSnapshot,
  coreTransactions,
  type Snapshot,
  type Transaction,
} from "../lib/merchant.ts";
import { applyTxPatch } from "../lib/transactionPatch.ts";
import { useLongerSnapshot } from "./useLongerSnapshot.ts";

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
  const loaded = useMemo(() => listed(snapshot), [listed, snapshot]);
  const accountIds = accountRowIds(source(snapshot.transactions), id);
  const since = snapshot.older?.starts
    ?.flatMap((s) => (accountIds.includes(s.accountId) ? [s.date] : []))
    .sort()[0];
  const enough = useCallback((read: Snapshot) => listed(read).length >= wanted, [listed, wanted]);
  const short = !!since && loaded.length < wanted;
  const { longer, loading, failed } = useLongerSnapshot(short, since, enough);
  const last = useRef<Snapshot>(undefined);
  const seen = useRef<Snapshot>(undefined);
  if (longer && longer !== seen.current) {
    seen.current = longer;
    last.current = longer;
  }
  useListEdits(
    useCallback((edits) => {
      for (const { id: row, patch } of edits)
        if (last.current) last.current = applyTxPatch(last.current, row, patch);
    }, []),
  );
  const held = short ? last.current : undefined;
  const read = useMemo(() => {
    const before = snapshot.older?.before;
    if (longer || !held || !before) return longer ?? snapshot;
    const older = held.transactions.filter((t) => t.date < before);
    return { ...held, transactions: [...snapshot.transactions, ...older] };
  }, [longer, held, snapshot]);
  const all = useMemo(() => listed(read), [listed, read]);
  return { accountIds, read, all, loading: loading && !held, failed };
};
