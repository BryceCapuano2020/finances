import { useCallback, useMemo, useRef } from "react";
import { useData } from "../data.tsx";
import { useListEdits } from "../lib/listEdits.ts";
import type { Snapshot, Transaction } from "../lib/merchant.ts";
import { applyTxPatch } from "../lib/transactionPatch.ts";
import { useLongerSnapshot } from "./useLongerSnapshot.ts";

const always = () => true;

export const useListedRows = (
  listed: (from: Snapshot) => Transaction[],
  since: string | undefined,
  wanted: number,
  complete: (from: Snapshot) => boolean = always,
) => {
  const { snapshot } = useData();
  const loaded = useMemo(() => listed(snapshot), [listed, snapshot]);
  const enough = useCallback(
    (read: Snapshot) => listed(read).length >= wanted && complete(read),
    [listed, wanted, complete],
  );
  const short = !!since && (loaded.length < wanted || !complete(snapshot));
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
  return { read, all, loading: loading && !held, failed };
};
