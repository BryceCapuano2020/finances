import { addDays, MAX_SNAPSHOT_DAYS } from "@finances/core";
import { useCallback, useMemo } from "react";
import { useData } from "../../data.tsx";
import { useHistorySnapshot } from "../../hooks/useHistorySnapshot.ts";
import { useLongerSnapshot } from "../../hooks/useLongerSnapshot.ts";
import type { Transaction } from "../../lib/merchant.ts";

interface Listed {
  rows: Transaction[];
  unread: string | undefined;
  pagedTo: string | undefined;
  from: string | undefined;
  byCategory: boolean;
}

export const useListTotals = ({ rows, unread, pagedTo, from, byCategory }: Listed) => {
  const { snapshot, today } = useData();
  const loadedFrom = snapshot.older?.before;
  const listedTo = rows.length
    ? rows.reduce((date, t) => (t.date < date ? t.date : date), pagedTo ?? "9999")
    : undefined;
  const oldest = (byCategory && from) || listedTo;
  const since =
    oldest && loadedFrom && oldest < loadedFrom ? `${oldest.slice(0, 7)}-01` : undefined;
  const tooFar = !!since && since < addDays(today, -MAX_SNAPSHOT_DAYS);
  const everything = tooFar || (byCategory && !from && !!unread && !!loadedFrom);
  const short = !everything && !!since;
  const { longer } = useLongerSnapshot(short, short ? since : undefined);
  const { history, fresh } = useHistorySnapshot(everything);
  const counting = useMemo(() => {
    if (!history) return longer ?? snapshot;
    const older = history.snapshot.transactions.filter((t) => t.date < (loadedFrom ?? ""));
    return { ...history.snapshot, transactions: [...snapshot.transactions, ...older] };
  }, [history, longer, snapshot, loadedFrom]);
  const current = !history || fresh;
  const reach = counting.older?.before;
  const whole = !reach || (!!from && from >= reach);
  const exact = current ? reach : loadedFrom;
  const complete = useCallback(
    (items: Transaction[]) =>
      items.every((t) => (!exact || t.date >= exact) && (!unread || t.date > unread)),
    [exact, unread],
  );
  return { counting, complete, whole, current };
};
