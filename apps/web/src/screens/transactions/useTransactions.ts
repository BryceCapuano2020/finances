import type { IsoMonth, TransactionQuery } from "@finances/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getJson } from "../../api.ts";
import { useData } from "../../data.tsx";
import { useEditors } from "../../hooks/useEditors.ts";
import { countedRows } from "../../lib/countedList.ts";
import { PAGE_SIZE, takeFirstTransactions, transactionsPath } from "../../lib/firstTransactions.ts";
import { type ListEdit, useListEdits } from "../../lib/listEdits.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { inMergedCategory } from "../../lib/mergedCategories.ts";
import { onlyTextNarrowed } from "../../lib/searchRefine.ts";
import { queryParams } from "../../lib/transactionFilters.ts";
import {
  type LinesEdit,
  patchRow,
  renameIn,
  sameMerchantIds,
  type TxPatch,
  withLines,
} from "../../lib/transactionPatch.ts";
import { inBackground } from "../../telemetry/index.ts";

export const useTransactions = (query: TransactionQuery, countedMonth: IsoMonth | null) => {
  const { snapshot, demo, today, patchTransaction, hiddenIds } = useData();
  const editors = useEditors();
  const [live, setLive] = useState<Transaction[]>([]);
  const [done, setDone] = useState(demo);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const cursor = useRef<Transaction | undefined>(undefined);
  const shownKey = useRef<string | null>(null);
  const key = queryParams(query).toString();
  const local = demo || countedMonth !== null;
  const counted = useMemo(
    () => (countedMonth ? countedRows(snapshot, countedMonth) : []),
    [snapshot, countedMonth],
  );

  const fetchPage = useCallback(
    (after?: Transaction, signal?: AbortSignal) => {
      const path = transactionsPath(key, today, after);
      const early = after ? null : takeFirstTransactions(path);
      return early ?? getJson<Transaction[]>(path, signal);
    },
    [key, today],
  );

  const onListEdits = useCallback((edits: ListEdit[]) => {
    const byId = new Map(edits.map((e) => [e.id, e.patch]));
    const gone = new Set(edits.filter((e) => e.removed).map((e) => e.id));
    setLive((list) =>
      list
        .filter((t) => !gone.has(t.id))
        .map((t) => {
          const change = byId.get(t.id);
          return change ? patchRow(t, change) : t;
        }),
    );
  }, []);
  useListEdits(onListEdits);
  const shownLive = useMemo(() => {
    const shown = hiddenIds.size ? live.filter((t) => !hiddenIds.has(t.id)) : live;
    return shown.map((t) => inMergedCategory(t, snapshot.categories));
  }, [live, hiddenIds, snapshot.categories]);

  useEffect(() => {
    if (local) return;
    let cancelled = false;
    const replaced = new AbortController();
    setLoading(true);
    setDone(false);
    // Adding to the search text only narrows the list. The local filter answers that from the rows
    // on screen, so the request is a refresh the person does not wait for.
    const refresh = shownKey.current !== null && onlyTextNarrowed(shownKey.current, key);
    shownKey.current = key;
    (refresh
      ? inBackground(() => fetchPage(undefined, replaced.signal))
      : fetchPage(undefined, replaced.signal)
    )
      .then((page) => {
        if (cancelled) return;
        cursor.current = page.at(-1);
        setLive(page);
        setDone(page.length < PAGE_SIZE);
        setError("");
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Request failed"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      replaced.abort();
    };
  }, [local, fetchPage, key]);

  const loadMore = async () => {
    setLoading(true);
    try {
      const page = await fetchPage(cursor.current);
      cursor.current = page.at(-1) ?? cursor.current;
      const known = new Set(live.map((t) => t.id));
      setLive((list) => {
        const shown = new Set(list.map((t) => t.id));
        return [...list, ...page.filter((t) => !shown.has(t.id))];
      });
      setDone(page.length < PAGE_SIZE || page.every((t) => known.has(t.id)));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setLoading(false);
    }
  };

  const patch = async (id: string, change: TxPatch) => {
    const before = live.find((t) => t.id === id);
    setLive((list) => list.map((t) => (t.id === id ? patchRow(t, change) : t)));
    await patchTransaction(id, change, true).catch((e: unknown) => {
      setLive((list) => list.map((t) => (t.id === id && before ? before : t)));
      throw e;
    });
  };

  const renameAll = async (from: string, to: string, exceptId: string) => {
    const ids = sameMerchantIds(live, from, exceptId);
    setLive((list) => renameIn(list, ids, to));
    const undo = await editors.renameMerchant(from, to, exceptId);
    return async () => {
      setLive((list) => renameIn(list, ids, from));
      await undo();
    };
  };

  const editLines = async (id: string, change: LinesEdit) => {
    const before = live.find((t) => t.id === id);
    setLive((list) => list.map((t) => (t.id === id ? withLines(t, change) : t)));
    await editors.editLines(id, change).catch((e: unknown) => {
      setLive((list) => list.map((t) => (t.id === id && before ? before : t)));
      throw e;
    });
  };

  const setTags = async (id: string, tagIds: string[]) => {
    await editors.setTags(id, tagIds);
    setLive((list) => list.map((t) => (t.id === id ? { ...t, tagIds } : t)));
  };

  return {
    transactions: countedMonth ? counted : demo ? snapshot.transactions : shownLive,
    done: local || done,
    loading,
    error,
    loadMore,
    patch,
    renameAll,
    editLines,
    setTags,
  };
};
