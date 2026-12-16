import type { IsoMonth, TransactionQuery } from "@finances/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getJson } from "../../api.ts";
import { useData } from "../../data.tsx";
import { useEditors } from "../../hooks/useEditors.ts";
import { countedRows } from "../../lib/countedList.ts";
import { useListEdits } from "../../lib/listEdits.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { queryParams } from "../../lib/transactionFilters.ts";
import {
  type LinesEdit,
  patchRow,
  renameIn,
  sameMerchantIds,
  type TxPatch,
  withLines,
} from "../../lib/transactionPatch.ts";

const PAGE_SIZE = 500;
const FROM = "2000-01-01";

export const useTransactions = (query: TransactionQuery, countedMonth: IsoMonth | null) => {
  const { snapshot, demo, today, patchTransaction } = useData();
  const editors = useEditors();
  const [live, setLive] = useState<Transaction[]>([]);
  const [done, setDone] = useState(demo);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reloads, setReloads] = useState(0);
  const handled = useRef(0);
  const key = queryParams(query).toString();
  const local = demo || countedMonth !== null;
  const counted = useMemo(
    () => (countedMonth ? countedRows(snapshot, countedMonth) : []),
    [snapshot, countedMonth],
  );

  const fetchPage = useCallback(
    (offset: number) => {
      const p = new URLSearchParams(key);
      if (!p.has("from")) p.set("from", FROM);
      if (!p.has("to")) p.set("to", today);
      p.set("limit", String(PAGE_SIZE));
      p.set("offset", String(offset));
      return getJson<Transaction[]>(`/api/transactions?${p}`);
    },
    [key, today],
  );

  const onListEdit = useCallback((edit?: { ids: string[]; patch: TxPatch }) => {
    if (!edit) return setReloads((n) => n + 1);
    const picked = new Set(edit.ids);
    setLive((list) => list.map((t) => (picked.has(t.id) ? patchRow(t, edit.patch) : t)));
  }, []);
  useListEdits(onListEdit);

  useEffect(() => {
    if (local) return;
    let cancelled = false;
    setLoading(true);
    setDone(false);
    fetchPage(0)
      .then((page) => {
        if (cancelled) return;
        setLive(page);
        setDone(page.length < PAGE_SIZE);
        setError("");
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Request failed"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [local, fetchPage]);

  useEffect(() => {
    if (local || reloads === handled.current) return;
    handled.current = reloads;
    let cancelled = false;
    fetchPage(0)
      .then((page) => {
        if (cancelled) return;
        const head = new Set(page.map((t) => t.id));
        setLive((list) => [...page, ...list.slice(PAGE_SIZE).filter((t) => !head.has(t.id))]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [local, fetchPage, reloads]);

  const loadMore = async () => {
    setLoading(true);
    try {
      const page = await fetchPage(live.length);
      const known = new Set(live.map((t) => t.id));
      const fresh = page.filter((t) => !known.has(t.id));
      setLive([...live, ...fresh]);
      setDone(page.length < PAGE_SIZE || fresh.length === 0);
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
    await patchTransaction(id, change).catch((e: unknown) => {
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
    setLive((list) => list.map((t) => (t.id === id ? withLines(t, change) : t)));
    await editors.editLines(id, change);
  };

  const setTags = async (id: string, tagIds: string[]) => {
    await editors.setTags(id, tagIds);
    setLive((list) => list.map((t) => (t.id === id ? { ...t, tagIds } : t)));
  };

  return {
    transactions: countedMonth ? counted : demo ? snapshot.transactions : live,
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
