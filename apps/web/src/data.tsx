import {
  type Account,
  addDays,
  type Snapshot as CoreSnapshot,
  historyStart,
  type Insight,
  type NetWorthBandPoint,
  type SavedFilter,
  todayIso,
} from "@finances/core";
import {
  createContext,
  type ReactNode,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ApiError, getJson, patchJson, postJson } from "./api.ts";
import { HISTORY_DAYS } from "./lib/constants.ts";
import { setShowCents } from "./lib/format.ts";
import { createLatest } from "./lib/latest.ts";
import { brandSnapshot, type Snapshot } from "./lib/merchant.ts";
import { mergeSavedFilters } from "./lib/mergeSavedFilters.ts";
import { netWorthPath, readBackfill, writeBackfill } from "./lib/netWorthQuery.ts";
import type { PlaidItem } from "./lib/plaid.ts";
import { presentAccounts } from "./lib/presentAccounts.ts";
import { RELOAD_KEY, shouldReloadPage } from "./lib/reload.ts";
import type { SyncStatus } from "./lib/syncStatus.ts";
import { applyTxPatch, type TxPatch } from "./lib/transactionPatch.ts";
import { createWriteTracker } from "./lib/writeTracker.ts";
import { inBackground } from "./telemetry/index.ts";

export interface Loaded {
  snapshot: Snapshot;
  insights: Insight[];
  syncs: SyncStatus;
  plaidItems: PlaidItem[];
  /** True when the bank list could not be read, so an empty list does not mean no banks. */
  plaidItemsFailed?: boolean;
  savedFilters: SavedFilter[];
  netWorth: NetWorthBandPoint[];
  backfill: boolean;
  demo: boolean;
  today: string;
  historyFrom: string;
  nowMs: number;
}

interface Loading {
  refreshing: boolean;
}

export interface Data extends Loaded, Loading {
  allAccounts: Account[];
  patchTransaction(id: string, patch: TxPatch, deferred?: boolean): Promise<void>;
  dismissInsight(key: string): Promise<void>;
  edit(change: (d: Loaded) => Loaded, send: () => Promise<unknown>): Promise<void>;
  editSnapshot(change: (s: Snapshot) => Snapshot, send: () => Promise<unknown>): Promise<void>;
  refresh(): Promise<void>;
  setBackfill(on: boolean): Promise<void>;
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

const DEMO_EDITS_KEY = "finances-demo-edits";

const readDemoEdits = (): Loaded | null => {
  try {
    const raw = sessionStorage.getItem(DEMO_EDITS_KEY);
    return raw ? (JSON.parse(raw) as Loaded) : null;
  } catch {
    return null;
  }
};

const writeDemoEdits = (data: Loaded) => {
  try {
    sessionStorage.setItem(DEMO_EDITS_KEY, JSON.stringify(data));
  } catch {
    sessionStorage.removeItem(DEMO_EDITS_KEY);
  }
};

const loadDemo = async (backfill: boolean): Promise<Loaded> => {
  const saved = readDemoEdits();
  if (saved) return { ...saved, backfill };
  const f = await import("./fixtures.ts");
  return {
    snapshot: brandSnapshot(
      new URLSearchParams(window.location.search).get("demo") === "net-in"
        ? f.netInDemoSnapshot()
        : f.demoSnapshot(),
    ),
    insights: f.demoInsights(),
    syncs: f.demoSyncs(),
    plaidItems: f.demoPlaidItems(),
    savedFilters: f.demoSavedFilters(),
    netWorth: f.demoNetWorth(backfill),
    backfill,
    demo: true,
    today: f.DEMO_TODAY,
    historyFrom: addDays(f.DEMO_TODAY, -HISTORY_DAYS),
    nowMs: Date.parse(`${f.DEMO_TODAY}T08:00:00Z`),
  };
};

const ALL_HISTORY_FROM = "2000-01-01";
const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const CLOCK_TICK_MS = 60_000;

const recover = (error: unknown): boolean => {
  if (!shouldReloadPage(error, sessionStorage.getItem(RELOAD_KEY) === "1")) return false;
  sessionStorage.setItem(RELOAD_KEY, "1");
  window.location.reload();
  return true;
};

/** Saved filters are optional, so they load after the screen is up (see `loadSavedFilters`). */
const loadLive = async (backfill: boolean): Promise<Loaded> => {
  const today = todayIso(new Date(), TIME_ZONE);
  const historyFrom = historyStart(today);
  const range = `from=${historyFrom}&to=${today}`;
  const [snapshot, insights, syncs, netWorth, banks] = await Promise.all([
    getJson<CoreSnapshot>(`/api/snapshot?${range}`).then(brandSnapshot),
    getJson<Insight[]>("/api/insights"),
    getJson<SyncStatus>("/api/sync-status"),
    getJson<NetWorthBandPoint[]>(netWorthPath(ALL_HISTORY_FROM, today, backfill)),
    getJson<{ items: PlaidItem[] }>("/api/plaid/items").then(
      (r) => ({ items: r.items, failed: false }),
      (e: unknown) => {
        if (shouldReloadPage(e, false)) throw e;
        return { items: [] as PlaidItem[], failed: true };
      },
    ),
  ]);
  return {
    snapshot,
    insights,
    syncs,
    netWorth,
    backfill,
    plaidItems: banks.items,
    plaidItemsFailed: banks.failed,
    savedFilters: [],
    demo: false,
    today,
    historyFrom,
    nowMs: Date.now(),
  };
};

const load = (): Promise<Loaded> => {
  const backfill = readBackfill(localStorage);
  if (new URLSearchParams(window.location.search).has("demo")) return loadDemo(backfill);
  sessionStorage.removeItem(DEMO_EDITS_KEY);
  return loadLive(backfill);
};

export const DataProvider = ({
  children,
  loading,
  failed,
}: {
  children: ReactNode;
  loading: ReactNode;
  failed: (message: string, retry: () => void) => ReactNode;
}) => {
  const [state, setState] = useState<State>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const pristine = useRef<Loaded | null>(null);
  const current = useRef<Loaded | null>(null);
  const shownBackfill = useRef(true);
  const tracker = useRef(createWriteTracker()).current;
  const refreshes = useRef(createLatest()).current;
  const netWorthRequests = useRef(createLatest()).current;
  const filterRequests = useRef(createLatest()).current;

  const commit = useCallback((data: Loaded) => {
    current.current = data;
    setState({ status: "ready", data });
  }, []);

  /**
   * Reads saved filters without holding anything up. A late answer is merged with edits made
   * meanwhile. A late failure keeps the list on screen, except a stale-page error, which reloads.
   */
  const loadSavedFilters = useCallback(() => {
    const asked = current.current?.savedFilters;
    if (!asked || current.current?.demo) return;
    const token = filterRequests.next();
    getJson<SavedFilter[]>("/api/saved-filters").then(
      (server) => {
        if (!filterRequests.isLatest(token)) return;
        const now = current.current;
        if (now)
          commit({ ...now, savedFilters: mergeSavedFilters(server, asked, now.savedFilters) });
      },
      (e: unknown) => {
        recover(e);
      },
    );
  }, [filterRequests, commit]);

  const reload = useCallback(() => {
    current.current = null;
    setState({ status: "loading" });
    load().then(
      (data) => {
        sessionStorage.removeItem(RELOAD_KEY);
        pristine.current = data;
        shownBackfill.current = data.backfill;
        commit(data);
        loadSavedFilters();
      },
      (e: unknown) => {
        if (!recover(e)) {
          setState({ status: "error", message: e instanceof Error ? e.message : "Request failed" });
        }
      },
    );
  }, [commit, loadSavedFilters]);

  useEffect(reload, [reload]);

  const update = useCallback(
    (change: (d: Loaded) => Loaded) => {
      if (current.current) commit(change(current.current));
    },
    [commit],
  );

  const demo = state.status === "ready" && state.data.demo;
  const demoData = demo ? state.data : null;
  useEffect(() => {
    if (demoData && demoData !== pristine.current) writeDemoEdits(demoData);
  }, [demoData]);
  const live = state.status === "ready" && !state.data.demo;

  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => update((d) => ({ ...d, nowMs: Date.now() })), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, [live, update]);

  /** Reads everything again. Returns null when a newer read has started, so the caller drops it. */
  const fetchFresh = useCallback(async (): Promise<Loaded | null> => {
    const token = refreshes.next();
    const fresh = await loadLive(readBackfill(localStorage));
    if (!refreshes.isLatest(token)) return null;
    return { ...fresh, savedFilters: current.current?.savedFilters ?? fresh.savedFilters };
  }, [refreshes]);

  const refresh = useCallback(async () => {
    if (demo) return;
    setRefreshing(true);
    try {
      const fresh = await fetchFresh();
      if (fresh) {
        shownBackfill.current = fresh.backfill;
        commit(fresh);
        loadSavedFilters();
      }
    } catch (e) {
      if (!recover(e)) throw e;
    } finally {
      setRefreshing(false);
    }
  }, [demo, fetchFresh, commit, loadSavedFilters]);

  // After a failed save: read the server once no save is in flight. If that read fails too
  // (for example offline), undo the failed changes instead. Never reload the page from here.
  const resync = useCallback(
    async (rollbacks: Array<() => void>) => {
      try {
        const fresh = await fetchFresh();
        if (tracker.busy()) for (const undo of rollbacks) undo();
        else if (fresh) {
          shownBackfill.current = fresh.backfill;
          commit(fresh);
          loadSavedFilters();
        }
      } catch {
        for (const undo of rollbacks) undo();
      }
    },
    [fetchFresh, tracker, commit, loadSavedFilters],
  );

  const edit = useCallback(
    async (change: (d: Loaded) => Loaded, send: () => Promise<unknown>) => {
      const before = current.current;
      update(change);
      const after = current.current;
      if (demo) return;
      tracker.start();
      let failure: { error: unknown } | null = null;
      try {
        await send();
      } catch (error) {
        failure = { error };
      }
      const undo = () => {
        if (before && current.current === after) commit(before);
      };
      const due = tracker.finish(failure ? undo : undefined);
      if (due) await resync(due);
      if (failure) throw failure.error;
    },
    [demo, update, commit, tracker, resync],
  );

  const editSnapshot = useCallback(
    (change: (s: Snapshot) => Snapshot, send: () => Promise<unknown>) =>
      edit(
        (d) => ({ ...d, snapshot: change(d.snapshot) }),
        () => inBackground(send),
      ),
    [edit],
  );

  const patchTransaction = useCallback(
    (id: string, patch: TxPatch, deferred = false) => {
      const send = () =>
        editSnapshot(
          (s) => applyTxPatch(s, id, patch),
          () => patchJson(`/api/transactions/${id}`, patch),
        );
      if (demo || !deferred) return send();
      // The Transactions list updates its row at once. Counts and queues catch up in a transition,
      // so the click paints without waiting for every snapshot figure to be recomputed.
      let sent: Promise<void> = Promise.resolve();
      startTransition(() => {
        sent = send();
      });
      return sent;
    },
    [demo, editSnapshot],
  );

  const setBackfill = useCallback(
    async (on: boolean) => {
      const token = netWorthRequests.next();
      writeBackfill(localStorage, on);
      update((d) => ({ ...d, backfill: on }));
      try {
        const netWorth = demo
          ? (await import("./fixtures.ts")).demoNetWorth(on)
          : await getJson<NetWorthBandPoint[]>(
              netWorthPath(ALL_HISTORY_FROM, todayIso(new Date(), TIME_ZONE), on),
            );
        if (!netWorthRequests.isLatest(token)) return;
        shownBackfill.current = on;
        update((d) => ({ ...d, netWorth }));
      } catch (e) {
        if (!netWorthRequests.isLatest(token)) return;
        const shown = shownBackfill.current;
        writeBackfill(localStorage, shown);
        update((d) => ({ ...d, backfill: shown }));
        throw e;
      }
    },
    [demo, update, netWorthRequests],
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

  const rawSnapshot = state.status === "ready" ? state.data.snapshot : null;
  const presented = useMemo(
    () => (rawSnapshot ? presentAccounts(rawSnapshot) : null),
    [rawSnapshot],
  );
  if (state.status === "loading") return <>{loading}</>;
  if (state.status === "error") return <>{failed(state.message, reload)}</>;
  setShowCents(state.data.snapshot.preferences?.showCents === true);
  return (
    <DataContext.Provider
      value={{
        ...state.data,
        snapshot: presented ?? state.data.snapshot,
        allAccounts: state.data.snapshot.accounts,
        refreshing,
        patchTransaction,
        dismissInsight,
        edit,
        editSnapshot,
        refresh,
        setBackfill,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};
