import {
  type ListTotal,
  listTotal,
  type TransactionQuery,
  wantedCategoryIds,
} from "@finances/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { getJson } from "../../api.ts";
import { useData } from "../../data.tsx";
import { formatNet, viewOptions } from "../../lib/format.ts";
import { coreSnapshot, coreTransactions, type Transaction } from "../../lib/merchant.ts";
import { queryParams } from "../../lib/transactionFilters.ts";

const LABEL = { spent: "Spent", received: "Received" };

const narrows = ({ reviewed: _, ...query }: TransactionQuery) =>
  queryParams(query).toString() !== "";

export const ListTotalFigure = ({
  query,
  rows,
  grouped,
}: {
  query: TransactionQuery;
  rows: Transaction[];
  grouped: boolean;
}) => {
  const { snapshot, demo, saves, hiddenIds } = useData();
  const shown = narrows(query);
  const { whole } = viewOptions();
  const params = queryParams(query);
  if (grouped) params.set("grouped", "1");
  if (!whole) params.set("cents", "1");
  for (const id of hiddenIds) params.append("without", id);
  const path = `/api/transactions/total?${params}`;
  const local = useMemo(
    () =>
      demo && shown
        ? listTotal(
            coreSnapshot(snapshot),
            coreTransactions(rows),
            {
              categoryIds: wantedCategoryIds(query, snapshot.categories),
              direction: query.direction,
              grouped,
            },
            { whole },
          )
        : null,
    [demo, shown, snapshot, rows, query, grouped, whole],
  );
  const [answer, setAnswer] = useState<{ path: string; total: ListTotal | null }>();

  const failed = useRef(false);
  const [retries, setRetries] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: new rows retry a total that failed
  useEffect(() => {
    if (failed.current) setRetries((n) => n + 1);
  }, [rows]);

  // Not on `rows`: they change again when the list answers, and the total is asked beside the list.
  // Every edit, Undo, save and sync gives a new snapshot, so that asks again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new snapshot or retry asks again
  useEffect(() => {
    if (demo || !shown) return;
    const replaced = new AbortController();
    failed.current = false;
    saves
      .settled()
      .then(() => getJson<ListTotal | null>(path, replaced.signal))
      .then((total) => setAnswer({ path, total }))
      .catch(() => {
        if (replaced.signal.aborted) return;
        failed.current = true;
        setAnswer(undefined);
      });
    return () => replaced.abort();
  }, [demo, shown, path, saves, snapshot, retries]);

  const total = demo ? local : shown && answer?.path === path ? answer.total : null;
  return total?.label ? (
    <div className="hero-stats list-total">
      <div className="hero-fig">
        <div className="label">{LABEL[total.label]}</div>
        <div className={`num value ${total.cents < 0 ? "pos" : ""}`}>{formatNet(total.cents)}</div>
      </div>
    </div>
  ) : null;
};
