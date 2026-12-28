import {
  type Account,
  addDays,
  type Snapshot as CoreSnapshot,
  editCrossesOlder,
  editMovesOlderTotals,
  editNeedsReread,
  editWithEvidence,
  type Insight,
  type NetWorthBandPoint,
  type SavedFilter,
  todayIso,
  withDefaults,
  withoutTransactions,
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
import { setAccent } from "./lib/accent.ts";
import { afterPaint } from "./lib/afterPaint.ts";
import { HISTORY_DAYS } from "./lib/constants.ts";
import { delayedCommit } from "./lib/delayedCommit.ts";
import { createEditLog } from "./lib/editLog.ts";
import { ALL_HISTORY_FROM, firstReads } from "./lib/firstReads.ts";
import { dropFirstTransactions, startFirstTransactions } from "./lib/firstTransactions.ts";
import { setShowCents } from "./lib/format.ts";
import { captureHeld, heldSoFar, holdOverReads } from "./lib/heldChanges.ts";
import { createLatest } from "./lib/latest.ts";
import { announceBankRows } from "./lib/listEdits.ts";
import { brandSnapshot, type Snapshot } from "./lib/merchant.ts";
import {
  forgetBackfillChoice,
  moveBackfillChoice,
  netWorthByAccountPath,
} from "./lib/netWorthQuery.ts";
import type { PlaidItem } from "./lib/plaid.ts";
import { savePreferences } from "./lib/preferenceWrites.ts";
import { presentAccounts } from "./lib/presentAccounts.ts";
import { isLeaving, RELOAD_KEY, shouldReloadPage } from "./lib/reload.ts";
import { startOf } from "./lib/start.ts";
import type { SyncStatus } from "./lib/syncStatus.ts";
import { applyTxPatch, type TxPatch } from "./lib/transactionPatch.ts";
import { createWriteTracker, readBetweenSaves } from "./lib/writeTracker.ts";
import { loadOpened, loadRoom, shownRoom } from "./rooms.tsx";
import { readLocation } from "./router.ts";
import { inBackground } from "./telemetry/index.ts";

export interface Loaded {
  snapshot: Snapshot;
  insights: Insight[];
  syncs: SyncStatus;
  plaidItems: PlaidItem[];
  /** True when the bank list could not be read, so an empty list does not mean no banks. */
  plaidItemsFailed?: boolean;
  bankSyncing?: boolean | undefined;
  savedFilters: SavedFilter[];
  netWorth: NetWorthBandPoint[];
  demo: boolean;
  today: string;
  historyFrom: string;
  nowMs: number;
}

interface Loading {
  refreshing: boolean;
}

type Transactions = Snapshot["transactions"];

export interface Data extends Loaded, Loading {
  loaded?: Snapshot;
  backfill: boolean;
  allAccounts: Account[];
  patchTransaction(id: string, patch: TxPatch, deferred?: boolean): Promise<void>;
  /**
   * The transactions with every edit so far, including one whose paint is still waiting in a
   * transition. A screen that picks its start once on mount reads this, not `snapshot`.
   */
  latestTransactions(): Transactions;
  hiddenIds: ReadonlySet<string>;
  setHidden(id: string, hide: boolean): void;
  dismissInsight(key: string): Promise<void>;
  edit(change: (d: Loaded) => Loaded, send: () => Promise<unknown>): Promise<void>;
  /** `stale` says the edit needs rows the loaded snapshot lacks, so it is read again once saved. */
  editSnapshot(
    change: (s: Snapshot) => Snapshot,
    send: () => Promise<unknown>,
    stale?: (before: Snapshot) => boolean,
  ): Promise<void>;
  /**
   * A change the server has not been sent yet. It stays over every read until `sent`. `drop` takes
   * it off again and keeps every edit made since.
   */
  hold(change: (s: Snapshot) => Snapshot): { sent(): void; drop(): void };
  refresh(): Promise<void>;
  takeIn(): Promise<void>;
  saves: Pick<ReturnType<typeof createWriteTracker>, "settled" | "started" | "busy">;
  setBackfill(on: boolean): Promise<void>;
}

type Read = Loaded & { withHeld: ReturnType<typeof captureHeld> };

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
const TOUR_EDITS_KEY = `${DEMO_EDITS_KEY}-tour`;

const editsKey = () =>
  new URLSearchParams(window.location.search).get("demo") === "tour"
    ? TOUR_EDITS_KEY
    : DEMO_EDITS_KEY;

const readDemoEdits = (): Loaded | null => {
  try {
    const raw = sessionStorage.getItem(editsKey());
    return raw ? (JSON.parse(raw) as Loaded) : null;
  } catch {
    return null;
  }
};

const writeDemoEdits = (data: Loaded) => {
  try {
    sessionStorage.setItem(editsKey(), JSON.stringify(data));
  } catch {
    sessionStorage.removeItem(editsKey());
  }
};

const demoData = (f: typeof import("./fixtures.ts")) => {
  const mode = new URLSearchParams(window.location.search).get("demo");
  if (mode === "net-in") return f.netInDemoSnapshot();
  return mode === "examples" ? f.withExamples(f.demoSnapshot()) : f.demoSnapshot();
};

const backfillOf = (snapshot: Pick<CoreSnapshot, "preferences">) =>
  withDefaults(snapshot.preferences ?? {}).netWorthBackfill;

const loadDemo = async (): Promise<Loaded> => {
  const saved = readDemoEdits();
  if (saved) return saved;
  const f = await import("./fixtures.ts");
  return {
    snapshot: brandSnapshot(demoData(f)),
    insights: f.demoInsights(),
    syncs: f.demoSyncs(),
    plaidItems: f.demoPlaidItems(),
    savedFilters: f.demoSavedFilters(),
    netWorth: f.demoNetWorthByAccount(true),
    demo: true,
    today: f.DEMO_TODAY,
    historyFrom: addDays(f.DEMO_TODAY, -HISTORY_DAYS),
    nowMs: Date.parse(`${f.DEMO_TODAY}T08:00:00Z`),
  };
};

const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const CLOCK_TICK_MS = 60_000;

const recover = (error: unknown): boolean => {
  if (!shouldReloadPage(error, sessionStorage.getItem(RELOAD_KEY) === "1")) return false;
  // Not handled, so a page that stays after all shows its error with Retry.
  if (isLeaving()) return false;
  sessionStorage.setItem(RELOAD_KEY, "1");
  window.location.reload();
  return true;
};

const optional = <T,>(request: Promise<T>, fallback: T): Promise<T> =>
  request.catch((e: unknown) => {
    if (shouldReloadPage(e, false)) throw e;
    return fallback;
  });

/** Saved filters are optional. Screens never wait for them: they fill in later. */
const fetchSavedFilters = (): Promise<SavedFilter[] | null> =>
  optional<SavedFilter[] | null>(getJson<SavedFilter[]>("/api/saved-filters"), null);

const loadLive = async (): Promise<Loaded> => {
  const reads = firstReads(new Date(), TIME_ZONE);
  const { today, historyFrom } = reads;
  const [snapshot, insights, syncs, netWorth, banks] = await Promise.all([
    getJson<CoreSnapshot>(reads.snapshot).then(brandSnapshot),
    getJson<Insight[]>(reads.insights),
    getJson<SyncStatus>(reads.syncs),
    getJson<NetWorthBandPoint[]>(reads.netWorth),
    getJson<{ items: PlaidItem[]; syncing?: boolean }>(reads.banks).then(
      (r) => ({ items: r.items, syncing: r.syncing, failed: false }),
      (e: unknown) => {
        if (shouldReloadPage(e, false)) throw e;
        return { items: [] as PlaidItem[], syncing: undefined, failed: true };
      },
    ),
  ]);
  return {
    snapshot,
    insights,
    syncs,
    netWorth,
    plaidItems: banks.items,
    plaidItemsFailed: banks.failed,
    bankSyncing: banks.syncing,
    savedFilters: [],
    demo: false,
    today,
    historyFrom,
    nowMs: Date.now(),
  };
};

const withoutPlan = (data: Loaded): Loaded => ({
  ...data,
  snapshot: { ...data.snapshot, budget: [] },
});

const load = (): Promise<Loaded> => {
  const variant = new URLSearchParams(window.location.search).get("demo");
  if (variant === "no-plan" && !readDemoEdits()) return loadDemo().then(withoutPlan);
  if (variant === "tour" && !readDemoEdits())
    return Promise.all([loadDemo(), import("./fixtureTour.ts")]).then(([d, t]) => t.toured(d));
  if (variant !== null) return loadDemo();
  sessionStorage.removeItem(DEMO_EDITS_KEY);
  sessionStorage.removeItem(TOUR_EDITS_KEY);
  const moved = moveBackfillChoice(localStorage, (netWorthBackfill) =>
    savePreferences({ netWorthBackfill }),
  );
  return moved ? moved.then(loadLive) : loadLive();
};

let firstLoad: Promise<Loaded> | null = null;

/** Starts the first read before React renders, so it overlaps the room chunk and the first render. */
export const startFirstLoad = (): void => {
  firstLoad ??= load();
  firstLoad.catch(dropFirstTransactions);
  startFirstTransactions(
    readLocation(),
    todayIso(new Date(), TIME_ZONE),
    new URLSearchParams(window.location.search).has("demo"),
  );
};

const takeLoad = (): Promise<Loaded> => {
  const started = firstLoad ?? load();
  firstLoad = null;
  return started;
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
  const log = useRef(createEditLog<Loaded>()).current;
  const refreshes = useRef(createLatest()).current;
  const netWorthRequests = useRef(createLatest()).current;
  const savedFilterReads = useRef(createLatest()).current;
  const bankRowsDue = useRef(false);
  const readOwed = useRef(false);
  const fetching = useRef(0);
  const loads = useRef(createLatest()).current;

  const commit = useCallback((data: Loaded) => {
    current.current = data;
    setState({ status: "ready", data });
  }, []);

  /**
   * Fills in saved filters after the screen is up. Only the newest read may commit, so an older
   * answer that lands first is dropped. Also drops the answer if the list changed meanwhile.
   */
  const syncSavedFilters = useCallback(async () => {
    const token = savedFilterReads.next();
    const base = current.current?.savedFilters;
    const fetched = await fetchSavedFilters();
    const now = current.current;
    if (!savedFilterReads.isLatest(token)) return;
    if (fetched && now && now.savedFilters === base) {
      log.amend((d) => ({ ...d, savedFilters: fetched }));
      commit({ ...now, savedFilters: fetched });
    }
  }, [commit, log, savedFilterReads]);

  const reload = useCallback(() => {
    savedFilterReads.next(); // a read started before this reload must not land on the new data
    current.current = null;
    setState({ status: "loading" });
    const load = loads.next();
    const opened = loadOpened(readLocation());
    opened.catch(() => undefined);
    takeLoad().then(
      (data) => {
        // First run takes the place of the opened screen, so it has to load too.
        const room = shownRoom(readLocation().path, startOf(data));
        Promise.all([opened, room === "first-run" && loadRoom(room)]).then(
          () => {
            if (loads.isLatest(load)) sessionStorage.removeItem(RELOAD_KEY);
          },
          () => undefined,
        );
        pristine.current = data;
        log.read(data);
        shownBackfill.current = backfillOf(data.snapshot);
        commit(data);
        if (!data.demo) void syncSavedFilters();
      },
      (e: unknown) => {
        if (!recover(e)) {
          setState({ status: "error", message: e instanceof Error ? e.message : "Request failed" });
        }
      },
    );
  }, [commit, log, syncSavedFilters, savedFilterReads, loads]);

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
    if (!demoData || demoData === pristine.current) return;
    // Saving stringifies every row and writes session storage, so it runs after the edit has
    // painted. A newer edit replaces a save that has not run yet. A page that closes first saves.
    const save = delayedCommit(() => writeDemoEdits(demoData));
    afterPaint(save.settle);
    return save.cancel;
  }, [demoData]);
  const live = state.status === "ready" && !state.data.demo;

  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => update((d) => ({ ...d, nowMs: Date.now() })), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, [live, update]);

  const commitRead = useCallback(
    ({ withHeld, ...fresh }: Read) => {
      shownBackfill.current = backfillOf(fresh.snapshot);
      log.read(fresh);
      const kept = heldSoFar();
      log.add((d) => ({ ...d, snapshot: editWithEvidence(d.snapshot, (s) => withHeld(s, kept)) }));
      commit(log.replay() ?? fresh);
      readOwed.current = false;
      if (bankRowsDue.current) announceBankRows();
      bankRowsDue.current = false;
    },
    [log, commit],
  );

  /** Reads everything again. Returns null when a newer read has started, so the caller drops it. */
  const fetchFresh = useCallback(async (): Promise<Read | null> => {
    const token = refreshes.next();
    const withHeld = captureHeld();
    fetching.current += 1;
    const fresh = await loadLive()
      .catch((e) => {
        if (refreshes.isLatest(token)) readOwed.current = true;
        throw e;
      })
      .finally(() => {
        fetching.current -= 1;
      });
    if (!refreshes.isLatest(token)) return null;
    // Taken after the read: saved filters can arrive while it is in flight.
    const savedFilters = current.current?.savedFilters ?? [];
    return { ...fresh, savedFilters, withHeld };
  }, [refreshes]);

  const refresh = useCallback(async () => {
    if (demo) return;
    setRefreshing(true);
    try {
      await readBetweenSaves(tracker, fetchFresh, (fresh) => {
        commitRead(fresh);
        void syncSavedFilters();
      });
    } catch (e) {
      if (!recover(e)) throw e;
    } finally {
      setRefreshing(false);
    }
  }, [demo, tracker, fetchFresh, commitRead, syncSavedFilters]);

  // Changes that are not saves of the person's own, so a refused save keeps them.
  const amend = useCallback(
    (change: (d: Loaded) => Loaded) => {
      log.amend(change);
      update(change);
    },
    [log, update],
  );

  // After a failed save or a stale edit: read the server once no save is in flight. A save made
  // during the read means reading again. If the read fails (for example offline), the screen keeps
  // what it holds. Never reload the page from here.
  const resync = useCallback(async () => {
    const release = tracker.hold();
    try {
      for (;;) {
        const seen = tracker.started();
        const fresh = await fetchFresh().catch((e) => {
          // A save made during this read asked for none of its own, so read again.
          if (tracker.started() === seen || tracker.reading() > 1) throw e;
          return null;
        });
        if (tracker.busy()) tracker.oweRead();
        else if (tracker.started() !== seen) continue;
        else if (fresh) commitRead(fresh);
        return;
      }
    } catch {
    } finally {
      release();
    }
  }, [fetchFresh, tracker, commitRead]);

  const readIfOwed = useCallback(() => {
    if (!readOwed.current || document.visibilityState !== "visible") return;
    if (!tracker.busy() && !tracker.reading() && !fetching.current) void resync();
  }, [tracker, resync]);

  useEffect(() => {
    window.addEventListener("focus", readIfOwed);
    document.addEventListener("visibilitychange", readIfOwed);
    return () => {
      window.removeEventListener("focus", readIfOwed);
      document.removeEventListener("visibilitychange", readIfOwed);
    };
  }, [readIfOwed]);

  const takeIn = useCallback(async () => {
    amend((d) => ({ ...d, bankSyncing: false }));
    const { takeInRows } = await import("./lib/syncWaits.ts");
    await takeInRows(() => readBetweenSaves(tracker, fetchFresh, commitRead), bankRowsDue);
  }, [amend, tracker, fetchFresh, commitRead]);

  // What the server last said under the edits it has not refused.
  const replay = useCallback(() => {
    const said = log.replay();
    const now = current.current;
    if (said && now) commit({ ...said, nowMs: now.nowMs });
  }, [log, commit]);

  const edit = useCallback(
    async (
      change: (d: Loaded) => Loaded,
      send: () => Promise<unknown>,
      stale?: (before: Snapshot) => boolean,
    ) => {
      const before = current.current;
      const wanted = !!before && (editNeedsReread(before.snapshot) || !!stale?.(before.snapshot));
      update(change);
      const after = current.current;
      const reread =
        wanted || (!!before && !!after && editCrossesOlder(before.snapshot, after.snapshot));
      const refused = log.add(change);
      if (demo) return;
      tracker.start();
      let failure: { error: unknown } | null = null;
      try {
        await send();
      } catch (error) {
        failure = { error };
        refused();
        replay();
      }
      // A read already under way reads again for this save, so it needs no second one.
      const owed = failure || ((reread || readOwed.current) && !tracker.reading());
      const due = tracker.finish(owed ? () => {} : undefined);
      // A refused save says so at once. The read after it can take as long as it likes.
      const read = due ? resync() : undefined;
      if (failure) throw failure.error;
      if (reread || !readOwed.current) await read;
    },
    [demo, update, tracker, log, replay, resync],
  );

  const editSnapshot = useCallback(
    (
      change: (s: Snapshot) => Snapshot,
      send: () => Promise<unknown>,
      stale?: (before: Snapshot) => boolean,
    ) =>
      edit(
        (d) => ({ ...d, snapshot: editWithEvidence(d.snapshot, change) }),
        () => inBackground(send),
        stale,
      ),
    [edit],
  );

  const hold = useCallback(
    (change: (s: Snapshot) => Snapshot) => {
      const held = holdOverReads(change);
      const apply = (d: Loaded) => ({ ...d, snapshot: editWithEvidence(d.snapshot, change) });
      const reread = () =>
        void edit(
          (d) => d,
          async () => {},
          () => true,
        );
      const before = current.current?.snapshot;
      update(apply);
      const remove = log.add(apply);
      const after = current.current?.snapshot;
      if (before && after && (editNeedsReread(before) || editCrossesOlder(before, after))) reread();
      return {
        sent: held.sent,
        drop: () => {
          held.drop();
          remove();
          replay();
          reread();
        },
      };
    },
    [edit, update, log, replay],
  );

  const patchTransaction = useCallback(
    (id: string, patch: TxPatch, deferred = false) => {
      const send = () =>
        editSnapshot(
          (s) => applyTxPatch(s, id, patch),
          () => patchJson(`/api/transactions/${id}`, patch),
          (s) => editMovesOlderTotals(s, id, patch),
        );
      if (demo || !deferred) return send();
      // The Transactions list updates its row at once. Counts and queues catch up in a transition
      // after the click has painted, so recomputing every snapshot figure cannot delay that paint.
      return new Promise<void>((resolve, reject) => {
        afterPaint(() => startTransition(() => send().then(resolve, reject)));
      });
    },
    [demo, editSnapshot],
  );

  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(new Set());
  const setHidden = useCallback((id: string, hide: boolean) => {
    setHiddenIds((held) => {
      const next = new Set(held);
      if (hide) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const latestTransactions = useCallback(
    (): Transactions => current.current?.snapshot.transactions ?? [],
    [],
  );

  const setBackfill = useCallback(
    async (on: boolean) => {
      const token = netWorthRequests.next();
      forgetBackfillChoice(localStorage);
      const write = (netWorthBackfill: boolean) =>
        editSnapshot(
          (s) => ({
            ...s,
            preferences: { ...withDefaults(s.preferences ?? {}), netWorthBackfill },
          }),
          () => savePreferences({ netWorthBackfill }),
        );
      const refused = write(on).then(
        () => null,
        (error: unknown) => ({ error }),
      );
      try {
        const netWorth = demo
          ? (await import("./fixtures.ts")).demoNetWorthByAccount(on)
          : await getJson<NetWorthBandPoint[]>(
              netWorthByAccountPath(ALL_HISTORY_FROM, todayIso(new Date(), TIME_ZONE), on),
            );
        const failure = await refused;
        if (failure) throw failure.error;
        if (!netWorthRequests.isLatest(token)) return;
        shownBackfill.current = on;
        amend((d) => ({ ...d, netWorth }));
      } catch (e) {
        if (!netWorthRequests.isLatest(token)) return;
        if (!(await refused)) await write(shownBackfill.current).catch(() => undefined);
        throw e;
      }
    },
    [demo, editSnapshot, amend, netWorthRequests],
  );

  const dismissInsight = useCallback(
    async (key: string) => {
      if (!demo) {
        await postJson(`/api/insights/${encodeURIComponent(key)}/dismiss`).catch((e) => {
          if (!(e instanceof ApiError && e.status === 404)) throw e;
        });
      }
      amend((d) => ({ ...d, insights: d.insights.filter((i) => i.key !== key) }));
    },
    [demo, amend],
  );

  const rawSnapshot = state.status === "ready" ? state.data.snapshot : null;
  const presented = useMemo(
    () => (rawSnapshot ? presentAccounts(withoutTransactions(rawSnapshot, hiddenIds)) : null),
    [rawSnapshot, hiddenIds],
  );
  if (state.status === "loading") return <>{loading}</>;
  if (state.status === "error") return <>{failed(state.message, reload)}</>;
  setShowCents(state.data.snapshot.preferences?.showCents === true);
  setAccent(withDefaults(state.data.snapshot.preferences ?? {}).accent);
  return (
    <DataContext.Provider
      value={{
        ...state.data,
        backfill: backfillOf(state.data.snapshot),
        snapshot: presented ?? state.data.snapshot,
        allAccounts: state.data.snapshot.accounts,
        refreshing,
        patchTransaction,
        latestTransactions,
        hiddenIds,
        setHidden,
        dismissInsight,
        edit,
        editSnapshot,
        hold,
        refresh,
        takeIn,
        saves: tracker,
        setBackfill,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};
