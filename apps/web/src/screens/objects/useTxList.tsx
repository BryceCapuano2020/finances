import { type NetCost, neverPostedIds } from "@finances/core";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { dayShown } from "../../lib/countedList.ts";
import { groupByDay } from "../../lib/groupByDay.ts";
import { coreSnapshot, type Transaction } from "../../lib/merchant.ts";
import { reviewIdsOf } from "../../lib/reviewCount.ts";
import { TxDrawer } from "../cashflow/TxDrawer.tsx";
import { DayGroup, NO_IDS } from "../transactions/DayGroup.tsx";

const noPick = () => {};

export const useTxList = (
  rows: Transaction[],
  nets: ReadonlyMap<string, NetCost | null>,
  transfers: ReadonlySet<string>,
  dayRows: Transaction[] = rows,
): { days: ReactNode; drawer: ReactNode } => {
  const { snapshot, patchTransaction } = useData();
  const toast = useToast();
  const [openTx, setOpenTx] = useState<string | null>(null);
  const shown = useMemo(() => dayShown(snapshot, dayRows), [snapshot, dayRows]);
  const names = useMemo(
    () => new Map(snapshot.categories.map((c) => [c.id, c])),
    [snapshot.categories],
  );
  const tagNames = useMemo(
    () => new Map((snapshot.tags ?? []).map((t) => [t.id, t.name])),
    [snapshot.tags],
  );
  const toggleReviewed = useCallback(
    (t: Transaction) => {
      void patchTransaction(t.id, { reviewed: !t.reviewed });
      if (!t.reviewed)
        toast.show("Marked reviewed", {
          label: "Undo",
          run: () => patchTransaction(t.id, { reviewed: false }),
        });
    },
    [patchTransaction, toast],
  );
  return {
    days: groupByDay(rows).map((g) => (
      <DayGroup
        key={g.date}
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
        neverPosted={neverPostedIds(coreSnapshot(snapshot))}
        reviewIds={reviewIdsOf(snapshot)}
        categories={snapshot.categories}
        selectedId={openTx}
        leaving={NO_IDS}
        pickerId={null}
        onSelect={setOpenTx}
        onToggleReviewed={toggleReviewed}
        onPick={noPick}
        onClosePicker={noPick}
      />
    )),
    drawer: openTx ? <TxDrawer id={openTx} onClose={() => setOpenTx(null)} /> : null,
  };
};
