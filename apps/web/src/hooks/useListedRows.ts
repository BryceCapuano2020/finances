import { olderStart } from "@finances/core";
import { useCallback, useMemo, useRef } from "react";
import { useData } from "../data.tsx";
import { useListEdits } from "../lib/listEdits.ts";
import { coreSnapshot, type Snapshot, type Transaction } from "../lib/merchant.ts";
import { applyTxPatch } from "../lib/transactionPatch.ts";
import { useHistorySnapshot } from "./useHistorySnapshot.ts";

const always = () => true;

export const useListedRows = (
  listed: (from: Snapshot) => Transaction[],
  older: boolean,
  wanted: number,
  complete: (from: Snapshot) => boolean = always,
) => {
  const { snapshot } = useData();
  const loaded = useMemo(() => listed(snapshot), [listed, snapshot]);
  const short = older && (loaded.length < wanted || !complete(snapshot));
  const { history, fresh, failed } = useHistorySnapshot(short);
  const longer = fresh ? history?.snapshot : undefined;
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
  const full = useMemo(() => {
    const before = snapshot.older?.before;
    if (longer || !held || !before) return longer ?? snapshot;
    const older = held.transactions.filter((t) => t.date < before);
    return { ...held, transactions: [...snapshot.transactions, ...older] };
  }, [longer, held, snapshot]);
  // A read for `complete` alone leaves the list on the loaded rows until more are wanted.
  const lacking = loaded.length < wanted;
  const read = lacking ? full : snapshot;
  const all = useMemo(() => listed(read), [listed, read]);
  const more = useMemo(
    () => listed(full).length > all.length || !!olderStart(coreSnapshot(full)),
    [listed, full, all],
  );
  const loading = short && lacking && !longer && !failed && !held;
  return { read, full, all, more, loading, failed };
};
