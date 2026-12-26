import type { IsoMonth, TransactionQuery } from "@finances/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getJson } from "../../api.ts";
import { useData } from "../../data.tsx";
import { useEditors } from "../../hooks/useEditors.ts";
import { afterPaint } from "../../lib/afterPaint.ts";
import { countedRows } from "../../lib/countedList.ts";
import { PAGE_SIZE, takeFirstTransactions, transactionsPath } from "../../lib/firstTransactions.ts";
import { holdsUnsent } from "../../lib/heldChanges.ts";
import { type ListEdit, useBankRows, useListEdits } from "../../lib/listEdits.ts";
import type { Snapshot, Transaction } from "../../lib/merchant.ts";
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

const painted = () => new Promise<void>(afterPaint);

export const useTransactions = (query: TransactionQuery, countedMonth: IsoMonth | null) => {
  const { snapshot, demo, today, patchTransaction, hiddenIds, saves } = useData();
  const editors = useEditors();
  const [live, setLive] = useState<Transaction[]>([]);
  const [done, setDone] = useState(demo);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const cursor = useRef<Transaction | undefined>(undefined);
  const shownKey = useRef<string | null>(null);
  const marks = useRef(0);
  const [answered, setAnswered] = useState<{ query: TransactionQuery; snapshot: Snapshot }>();
  // Read when a request starts. Neither a new query object nor an edit asks for the list again.
  const asking = useRef({ query, snapshot });
  asking.current = { query, snapshot };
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
    const asked = asking.current;
    const unsaved = saves.busy() || holdsUnsent();
    const seen = saves.started();
    (refresh
      ? inBackground(() => fetchPage(undefined, replaced.signal))
      : fetchPage(undefined, replaced.signal)
    )
      .then((page) => {
        if (cancelled) return;
        cursor.current = page.at(-1);
        setLive(page);
        setDone(page.length < PAGE_SIZE);
        const settled = !unsaved && saves.started() === seen;
        setAnswered(page.length < PAGE_SIZE && settled ? asked : undefined);
        setError("");
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Request failed"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      replaced.abort();
    };
  }, [local, fetchPage, key, saves]);

  const readAgain = useCallback(async () => {
    if (local) return;
    const asked = shownKey.current;
    for (;;) {
      const marked = marks.current;
      await painted();
      await saves.settled();
      const seen = saves.started();
      const last = cursor.current;
      const rows: Transaction[] = [];
      let page: Transaction[];
      do {
        page = await fetchPage(rows.at(-1));
        rows.push(...page);
      } while (
        page.length === PAGE_SIZE &&
        last &&
        !rows.some((t) => t.id === last.id) &&
        (rows.at(-1)?.date ?? "") >= last.date
      );
      await painted();
      if (asked !== shownKey.current) return;
      if (saves.started() !== seen || marks.current !== marked || cursor.current !== last) continue;
      cursor.current = rows.at(-1);
      setLive(rows);
      setDone(page.length < PAGE_SIZE);
      return;
    }
  }, [local, fetchPage, saves]);
  const onBankRows = useCallback(() => {
    readAgain().catch((e) => setError(e instanceof Error ? e.message : "Request failed"));
  }, [readAgain]);
  useBankRows(onBankRows);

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
    marks.current += 1;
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
    pagedTo: cursor.current?.date,
    // The query whose every match is loaded, until anything changes the snapshot it was read under.
    wholeFor: !local && answered?.snapshot === snapshot ? answered.query : undefined,
    loading,
    error,
    loadMore,
    patch,
    renameAll,
    editLines,
    setTags,
  };
};
