import { type NetCost, neverPostedIds, parentId } from "@finances/core";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { dayShown } from "../../lib/countedList.ts";
import { groupByDay } from "../../lib/groupByDay.ts";
import { transactionsHref } from "../../lib/hashRoute.ts";
import { announceListEdits } from "../../lib/listEdits.ts";
import { coreSnapshot, type Snapshot, type Transaction } from "../../lib/merchant.ts";
import { reviewIdsOf } from "../../lib/reviewCount.ts";
import { TxDrawer } from "../cashflow/TxDrawer.tsx";
import { DayGroup, NO_IDS } from "../transactions/DayGroup.tsx";

const noPick = () => {};

export const useTxList = (
  rows: Transaction[],
  nets: ReadonlyMap<string, NetCost | null>,
  transfers: ReadonlySet<string>,
  dayRows: Transaction[] = rows,
  from?: Snapshot,
): { days: ReactNode; drawer: ReactNode } => {
  const { snapshot, today, patchTransaction } = useData();
  const toast = useToast();
  const [openTx, setOpenTx] = useState<string | null>(null);
  const read = from ?? snapshot;
  const shown = useMemo(() => dayShown(read, dayRows), [read, dayRows]);
  const names = useMemo(
    () => new Map(snapshot.categories.map((c) => [c.id, c])),
    [snapshot.categories],
  );
  const tagNames = useMemo(
    () => new Map((snapshot.tags ?? []).map((t) => [t.id, t.name])),
    [snapshot.tags],
  );
  const open = useCallback(
    (id: string) => {
      const parent = parentId(id);
      if (snapshot.transactions.some((t) => t.id === parent)) return setOpenTx(id);
      const date = dayRows.find((t) => t.id === parent)?.date;
      if (date) window.location.hash = transactionsHref(parent, date);
    },
    [snapshot.transactions, dayRows],
  );
  const toggleReviewed = useCallback(
    (t: Transaction) => {
      const mark = (reviewed: boolean) => {
        announceListEdits([{ id: t.id, patch: { reviewed } }]);
        return patchTransaction(t.id, { reviewed });
      };
      void mark(!t.reviewed);
      if (!t.reviewed) toast.show("Marked reviewed", { label: "Undo", run: () => mark(false) });
    },
    [patchTransaction, toast],
  );
  return {
    days: groupByDay(rows).map((g) => (
      <DayGroup
        key={g.date}
        today={today}
        group={g}
        spendCents={
          dayRows.filter((t) => t.date === g.date).length > 1 ? (shown.totals.get(g.date) ?? 0) : 0
        }
        shown={shown.rows}
        partial={shown.partial}
        names={names}
        tagNames={tagNames}
        nets={nets}
        transfers={transfers}
        neverPosted={neverPostedIds(coreSnapshot(read))}
        reviewIds={reviewIdsOf(snapshot)}
        categories={snapshot.categories}
        selectedId={openTx}
        leaving={NO_IDS}
        pickerId={null}
        onSelect={open}
        onToggleReviewed={toggleReviewed}
        onPick={noPick}
        onClosePicker={noPick}
      />
    )),
    drawer: openTx ? <TxDrawer id={openTx} onClose={() => setOpenTx(null)} /> : null,
  };
};
