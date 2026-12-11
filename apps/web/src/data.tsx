import { addDays, type Insight, type NetWorthPoint, type Snapshot, todayIso } from "@finances/core";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { ApiError, getJson, patchJson, postJson } from "./api.ts";
import { HISTORY_DAYS } from "./lib/constants.ts";
import type { PlaidItem } from "./lib/plaid.ts";
import { shouldReloadPage } from "./lib/reload.ts";
import type { SyncStatus } from "./lib/syncStatus.ts";
import type { TxPatch } from "./lib/transactionPatch.ts";

export interface Loaded {
  snapshot: Snapshot;
  insights: Insight[];
  syncs: SyncStatus;
  plaidItems: PlaidItem[];
  netWorth: NetWorthPoint[];
  demo: boolean;
  today: string;
  nowMs: number;
}

interface Loading {
  refreshing: boolean;
}

export interface Data extends Loaded, Loading {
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

export const DataContext = createContext<Data | null>(null);

export const useData = (): Data => {
  const value = useContext(DataContext);
  if (!value) throw new Error("Missing DataProvider");
  return value;
};

const loadDemo = async (): Promise<Loaded> => {
  const f = await import("./fixtures.ts");
  return {
    snapshot: f.demoSnapshot(),
    insights: f.demoInsights(),
    syncs: f.demoSyncs(),
    plaidItems: f.demoPlaidItems(),
    netWorth: f.demoNetWorth(),
    demo: true,
    today: f.DEMO_TODAY,
    nowMs: Date.parse(`${f.DEMO_TODAY}T08:00:00Z`),
  };
};

const ALL_HISTORY_FROM = "2000-01-01";
const RELOAD_KEY = "finances-reloaded";

const recover = (error: unknown): boolean => {
  if (!shouldReloadPage(error, sessionStorage.getItem(RELOAD_KEY) === "1")) return false;
  sessionStorage.setItem(RELOAD_KEY, "1");
  window.location.reload();
  return true;
};

const loadLive = async (): Promise<Loaded> => {
  const today = todayIso(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  const range = `from=${addDays(today, -HISTORY_DAYS)}&to=${today}`;
  const [snapshot, insights, syncs, netWorth, plaidItems] = await Promise.all([
    getJson<Snapshot>(`/api/snapshot?${range}`),
    getJson<Insight[]>("/api/insights"),
    getJson<SyncStatus>("/api/sync-status"),
    getJson<NetWorthPoint[]>(`/api/net-worth?from=${ALL_HISTORY_FROM}&to=${today}`),
    getJson<{ items: PlaidItem[] }>("/api/plaid/items").then((r) => r.items),
  ]);
  return {
    snapshot,
    insights,
    syncs,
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
  const [refreshing, setRefreshing] = useState(false);

  const reload = useCallback(() => {
    setState({ status: "loading" });
    load().then(
      (data) => {
        sessionStorage.removeItem(RELOAD_KEY);
        setState({ status: "ready", data });
      },
      (e: unknown) => {
        if (!recover(e)) {
          setState({ status: "error", message: e instanceof Error ? e.message : "Request failed" });
        }
      },
    );
  }, []);

  useEffect(reload, [reload]);

  const update = useCallback((change: (d: Loaded) => Loaded) => {
    setState((s) => (s.status === "ready" ? { status: "ready", data: change(s.data) } : s));
  }, []);

  const demo = state.status === "ready" && state.data.demo;

  const refresh = useCallback(async () => {
    if (demo) return;
    setRefreshing(true);
    try {
      const fresh = await loadLive();
      update(() => fresh);
    } catch (e) {
      if (!recover(e)) throw e;
    } finally {
      setRefreshing(false);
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
    <DataContext.Provider
      value={{
        ...state.data,
        refreshing,
        patchTransaction,
        dismissInsight,
        edit,
        editSnapshot,
        refresh,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};
