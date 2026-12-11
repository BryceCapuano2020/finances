import type { Transaction } from "@finances/core";
import { useCallback, useEffect, useState } from "react";
import { getJson } from "../../api.ts";
import { useData } from "../../data.tsx";
import type { TxPatch } from "../../lib/transactionPatch.ts";

const PAGE_SIZE = 500;
const FROM = "2000-01-01";

export const useTransactions = () => {
  const { snapshot, demo, today, patchTransaction } = useData();
  const [live, setLive] = useState<Transaction[]>([]);
  const [done, setDone] = useState(demo);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadMore = useCallback(async () => {
    setLoading(true);
    try {
      const page = await getJson<Transaction[]>(
        `/api/transactions?from=${FROM}&to=${today}&limit=${PAGE_SIZE}&offset=${live.length}`,
      );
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
  }, [live, today]);

  useEffect(() => {
    if (!demo && live.length === 0 && !done) loadMore();
  }, [demo, live.length, done, loadMore]);

  const patch = async (id: string, change: TxPatch) => {
    await patchTransaction(id, change);
    setLive((list) => list.map((t) => (t.id === id ? ({ ...t, ...change } as Transaction) : t)));
  };

  return {
    transactions: demo ? snapshot.transactions : live,
    done,
    loading,
    error,
    loadMore,
    patch,
  };
};
