import type { Insight, PaperRun, Snapshot, SyncResult } from "@finances/core";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { getJson, patchJson, postJson } from "./api.ts";
import { DEMO_TODAY, demoInsights, demoRuns, demoSnapshot, demoSyncs } from "./fixtures.ts";
import { addDays } from "./lib/dates.ts";

export interface TransactionPatch {
  categoryId?: string | null;
  notes?: string;
  reviewed?: boolean;
}

export interface Data {
  snapshot: Snapshot;
  insights: Insight[];
  runs: PaperRun[];
  syncs: SyncResult[];
  demo: boolean;
  today: string;
  nowMs: number;
  patchTransaction(id: string, patch: TransactionPatch): Promise<void>;
  dismissInsight(key: string): Promise<void>;
}

type Loaded = Pick<Data, "snapshot" | "insights" | "runs" | "syncs" | "demo" | "today" | "nowMs">;

const Context = createContext<Data | null>(null);

export const useData = (): Data => {
  const value = useContext(Context);
  if (!value) throw new Error("Missing DataProvider");
  return value;
};

const orEmpty = <T,>(promise: Promise<T[]>): Promise<T[]> => promise.catch(() => []);

const demoLoaded = (): Loaded => ({
  snapshot: demoSnapshot(),
  insights: demoInsights(),
  runs: demoRuns(),
  syncs: demoSyncs(),
  demo: true,
  today: DEMO_TODAY,
  nowMs: Date.parse(`${DEMO_TODAY}T08:00:00Z`),
});

const load = async (): Promise<Loaded> => {
  if (new URLSearchParams(window.location.search).has("demo")) return demoLoaded();
  const today = new Date().toISOString().slice(0, 10);
  try {
    const snapshot = await getJson<Snapshot>(
      `/api/snapshot?from=${addDays(today, -365)}&to=${today}`,
    );
    const [insights, runs, syncs] = await Promise.all([
      orEmpty(getJson<Insight[]>("/api/insights")),
      orEmpty(getJson<PaperRun[]>("/api/baseline/runs?limit=60")),
      orEmpty(getJson<SyncResult[]>("/api/sync-status")),
    ]);
    return { snapshot, insights, runs, syncs, demo: false, today, nowMs: Date.now() };
  } catch {
    return demoLoaded();
  }
};

export const DataProvider = ({ children }: { children: ReactNode }) => {
  const [state, setState] = useState<Loaded | null>(null);

  useEffect(() => {
    load().then(setState);
  }, []);

  const patchTransaction = useCallback(
    async (id: string, patch: TransactionPatch) => {
      if (state && !state.demo) await patchJson(`/api/transactions/${id}`, patch);
      setState((s) =>
        s
          ? {
              ...s,
              snapshot: {
                ...s.snapshot,
                transactions: s.snapshot.transactions.map((t) =>
                  t.id === id ? ({ ...t, ...patch } as typeof t) : t,
                ),
              },
            }
          : s,
      );
    },
    [state],
  );

  const dismissInsight = useCallback(
    async (key: string) => {
      if (state && !state.demo) await postJson(`/api/insights/${encodeURIComponent(key)}/dismiss`);
      setState((s) => (s ? { ...s, insights: s.insights.filter((i) => i.key !== key) } : s));
    },
    [state],
  );

  if (!state) return <p className="loading">Loading</p>;
  return (
    <Context.Provider value={{ ...state, patchTransaction, dismissInsight }}>
      {children}
    </Context.Provider>
  );
};
