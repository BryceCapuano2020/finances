import {
  addDays,
  type Insight,
  type NetWorthPoint,
  type PaperRun,
  type Snapshot,
  todayIso,
} from "@finances/core";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { ApiError, getJson, patchJson, postJson } from "./api.ts";
import { HISTORY_DAYS } from "./lib/constants.ts";
import type { LlmBudget } from "./lib/llm.ts";
import type { PlaidItem } from "./lib/plaid.ts";
import type { SyncStatus } from "./lib/syncStatus.ts";
import type { TxPatch } from "./lib/transactionPatch.ts";

export interface Loaded {
  snapshot: Snapshot;
  insights: Insight[];
  runs: PaperRun[];
  syncs: SyncStatus;
  llm: LlmBudget;
  plaidItems: PlaidItem[];
  netWorth: NetWorthPoint[];
  demo: boolean;
  today: string;
  nowMs: number;
}

export interface Data extends Loaded {
  patchTransaction(id: string, patch: TxPatch): Promise<void>;
  dismissInsight(key: string): Promise<void>;
  edit(change: (d: Loaded) => Loaded, send: () => Promise<unknown>): Promise<void>;
  editSnapshot(change: (s: Snapshot) => Snapshot, send: () => Promise<unknown>): Promise<void>;
  refresh(): Promise<void>;
}

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: Loaded };

const Context = createContext<Data | null>(null);

export const useData = (): Data => {
  const value = useContext(Context);
  if (!value) throw new Error("Missing DataProvider");
  return value;
};

const loadDemo = async (): Promise<Loaded> => {
  const f = await import("./fixtures.ts");
  return {
    snapshot: f.demoSnapshot(),
    insights: f.demoInsights(),
    runs: f.demoRuns(),
    syncs: f.demoSyncs(),
    llm: f.demoLlm(),
    plaidItems: f.demoPlaidItems(),
    netWorth: f.demoNetWorth(),
    demo: true,
    today: f.DEMO_TODAY,
    nowMs: Date.parse(`${f.DEMO_TODAY}T08:00:00Z`),
  };
};

const loadLive = async (): Promise<Loaded> => {
  const today = todayIso();
  const range = `from=${addDays(today, -HISTORY_DAYS)}&to=${today}`;
  const [snapshot, insights, runs, syncs, llm, netWorth, plaidItems] = await Promise.all([
    getJson<Snapshot>(`/api/snapshot?${range}`),
    getJson<Insight[]>("/api/insights"),
    getJson<PaperRun[]>("/api/baseline/runs?limit=60"),
    getJson<SyncStatus>("/api/sync-status"),
    getJson<LlmBudget>("/api/llm/budget"),
    getJson<NetWorthPoint[]>(`/api/net-worth?${range}`),
    getJson<{ items: PlaidItem[] }>("/api/plaid/items").then((r) => r.items),
  ]);
  return {
    snapshot,
    insights,
    runs,
    syncs,
    llm,
    netWorth,
    plaidItems,
    demo: false,
    today,
    nowMs: Date.now(),
  };
};

const load = (): Promise<Loaded> =>
  new URLSearchParams(window.location.search).has("demo") ? loadDemo() : loadLive();

export const DataProvider = ({ children }: { children: ReactNode }) => {
  const [state, setState] = useState<State>({ status: "loading" });

  const reload = useCallback(() => {
    setState({ status: "loading" });
    load().then(
      (data) => setState({ status: "ready", data }),
      (e: unknown) =>
        setState({ status: "error", message: e instanceof Error ? e.message : "Request failed" }),
    );
  }, []);

  useEffect(reload, [reload]);

  const update = useCallback((change: (d: Loaded) => Loaded) => {
    setState((s) => (s.status === "ready" ? { status: "ready", data: change(s.data) } : s));
  }, []);

  const demo = state.status === "ready" && state.data.demo;

  const refresh = useCallback(async () => {
    if (!demo) {
      const fresh = await loadLive();
      update(() => fresh);
    }
  }, [demo, update]);

  const edit = useCallback(
    async (change: (d: Loaded) => Loaded, send: () => Promise<unknown>) => {
      update(change);
      if (demo) return;
      await send().catch(async (e: unknown) => {
        await refresh();
        throw e;
      });
    },
    [demo, update, refresh],
  );

  const editSnapshot = useCallback(
    (change: (s: Snapshot) => Snapshot, send: () => Promise<unknown>) =>
      edit((d) => ({ ...d, snapshot: change(d.snapshot) }), send),
    [edit],
  );

  const patchTransaction = useCallback(
    async (id: string, patch: TxPatch) => {
      if (!demo) await patchJson(`/api/transactions/${id}`, patch);
      update((d) => ({
        ...d,
        snapshot: {
          ...d.snapshot,
          transactions: d.snapshot.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        },
      }));
    },
    [demo, update],
  );

  const dismissInsight = useCallback(
    async (key: string) => {
      if (!demo) {
        await postJson(`/api/insights/${encodeURIComponent(key)}/dismiss`).catch((e) => {
          if (!(e instanceof ApiError && e.status === 404)) throw e;
        });
      }
      update((d) => ({ ...d, insights: d.insights.filter((i) => i.key !== key) }));
    },
    [demo, update],
  );

  if (state.status === "loading") return <p className="loading">Loading</p>;
  if (state.status === "error") {
    return (
      <div className="loading" role="alert">
        <p>Could not load your data. {state.message}</p>
        <button type="button" className="btn primary" onClick={reload}>
          Retry
        </button>
      </div>
    );
  }
  return (
    <Context.Provider
      value={{ ...state.data, patchTransaction, dismissInsight, edit, editSnapshot, refresh }}
    >
      {children}
    </Context.Provider>
  );
};
