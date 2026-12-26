import {
  type ChangeBatch,
  type ChangeGroup,
  type ChangeRow,
  laterChange,
  type ObjectRef,
  objectRows,
} from "@finances/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, errorMessage, getJson, postJson } from "../api.ts";
import { useRouteReady } from "../components/RouteStage.tsx";
import { useToast } from "../components/Toast.tsx";
import { useData } from "../data.tsx";
import {
  applyGroupUndo,
  applyUndo,
  batchSummary,
  demoUndo,
  groupId,
  groupSummary,
  groupUndoBatch,
  nameLookup,
  sessionKey,
  sessionPending,
  skippedLabel,
  type UndoResult,
  undoRefusal,
} from "../lib/activity.ts";
import { useBankRows } from "../lib/listEdits.ts";
import { type RunRefusal, runWords, type SyncRunView } from "../lib/syncRuns.ts";
import { inBackground } from "../telemetry/index.ts";

interface Page {
  batches: ChangeBatch[];
  next: string | null;
}

interface DemoUndone {
  batch: ChangeBatch;
  skipped: ChangeRow[];
}

export type ActivityStatus = "loading" | "ready" | "failed";

const PAGE_SIZE = 50;
const DEMO_CLOCK = "T15:30:00Z";

const fetchPage = (
  cursor: string | null,
  connection: string | null,
  object: ObjectRef | null,
): Promise<Page> =>
  getJson<Page>(
    `/api/changes?limit=${PAGE_SIZE}${cursor ? `&before=${cursor}` : ""}${
      connection ? `&connection=${encodeURIComponent(connection)}` : ""
    }${object ? `&object=${object.kind}&id=${encodeURIComponent(object.id)}` : ""}`,
  );

// Re-reads from the top until the oldest row loaded before is back, so a refresh keeps the list.
const rereadPages = async (
  oldestId: string | undefined,
  connection: string | null,
  object: ObjectRef | null,
): Promise<Page> => {
  let page = await fetchPage(null, connection, object);
  let batches = page.batches ?? [];
  while (page.next && oldestId && !batches.some((b) => b.id === oldestId)) {
    page = await fetchPage(page.next, connection, object);
    batches = [...batches, ...(page.batches ?? [])];
  }
  return { batches, next: page.next ?? null };
};

const connectionOf = (batch: ChangeBatch): string | undefined =>
  batch.connectionId ?? (batch.actor.kind === "agent" ? batch.actor.connectionId : undefined);

const demoObjectPage = async (object: ObjectRef): Promise<Page> => {
  const fixtures = await import("../fixtureChanges.ts");
  const batches = [...fixtures.demoChanges(), ...fixtures.demoObjectChanges()]
    .filter((b) => b.actor.kind !== "sync")
    .map((b) => ({ ...b, rows: objectRows(b, object) }))
    .filter((b) => b.rows.length > 0)
    .sort((a, b) => b.at.localeCompare(a.at));
  return { batches, next: null };
};

const demoPage = async (connection: string | null): Promise<Page> => {
  const all = (await import("../fixtureChanges.ts")).demoChanges();
  const batches = connection
    ? all.filter((b) => (connection === "app" ? !connectionOf(b) : connectionOf(b) === connection))
    : all;
  return { batches, next: null };
};

const fromResponse = ({ skipped = [], ...batch }: ChangeBatch & { skipped?: ChangeRow[] }) => ({
  batches: [batch],
  skipped,
});

export const useActivity = (connection: string | null, object: ObjectRef | null = null) => {
  const { demo, snapshot, today, edit, refresh } = useData();
  const toast = useToast();
  const [batches, setBatches] = useState<ChangeBatch[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [status, setStatus] = useState<ActivityStatus>("loading");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refused, setRefused] = useState<(RunRefusal & { runId: string }) | null>(null);
  const [skipped, setSkipped] = useState<Record<string, number>>({});
  const [stuck, setStuck] = useState<string | null>(null);
  const loadingMore = useRef(false);
  const listed = useRef(batches);
  listed.current = batches;
  const requestId = useRef(0);
  const oldest = useRef<string | undefined>(undefined);
  const undone = useRef(0);
  const nameOf = useMemo(
    () => nameLookup(snapshot.categories, snapshot.tags, snapshot.accounts),
    [snapshot.categories, snapshot.tags, snapshot.accounts],
  );

  oldest.current = batches.at(-1)?.id;

  const load = useCallback(() => {
    const id = ++requestId.current;
    setStatus("loading");
    (demo
      ? object
        ? demoObjectPage(object)
        : demoPage(connection)
      : object
        ? inBackground(() => fetchPage(null, connection, object))
        : fetchPage(null, connection, object)
    ).then(
      (page) => {
        if (id !== requestId.current) return;
        setBatches(page.batches ?? []);
        setNext(page.next ?? null);
        setStatus("ready");
      },
      () => {
        if (id === requestId.current) setStatus("failed");
      },
    );
  }, [demo, connection, object]);

  useEffect(load, [load]);
  useRouteReady(status !== "loading");

  const more = useCallback(async () => {
    if (!next || loadingMore.current) return;
    loadingMore.current = true;
    const id = requestId.current;
    try {
      const page = await fetchPage(next, connection, object);
      if (id !== requestId.current) return;
      setBatches((current) => [...current, ...page.batches]);
      setNext(page.next ?? null);
    } catch (e) {
      toast.refuse(errorMessage(e));
    } finally {
      loadingMore.current = false;
    }
  }, [next, connection, object, toast]);

  const syncWithServer = useCallback(async () => {
    if (demo) return;
    const id = requestId.current;
    try {
      const page = await rereadPages(oldest.current, connection, object);
      if (id !== requestId.current) return;
      setBatches(page.batches);
      setNext(page.next);
    } catch {
      return;
    }
  }, [demo, connection, object]);
  useBankRows(syncWithServer);

  const finish = useCallback(
    (result: UndoResult, key: string, message: string) => {
      setBatches((current) => applyUndo(current, result));
      void syncWithServer();
      const count = result.skipped.length;
      if (count > 0) setSkipped((current) => ({ ...current, [key]: count }));
      toast.show(count > 0 ? `${message}, ${skippedLabel(count)}` : message);
    },
    [toast, syncWithServer],
  );

  const failed = useCallback(
    (e: unknown, shownInline = false) => {
      const conflict = e instanceof ApiError && e.status === 409;
      if (!shownInline) toast.refuse(conflict ? undoRefusal(e.message) : errorMessage(e));
      void syncWithServer();
    },
    [toast, syncWithServer],
  );

  const demoUndone = useCallback(
    async (batch: ChangeBatch): Promise<DemoUndone> => {
      undone.current += 1;
      const id = `undo-${undone.current}`;
      const { changedSince } = await import("../fixtureChanges.ts");
      return demoUndo(batch, id, `${today}${DEMO_CLOCK}`, changedSince);
    },
    [today],
  );

  const guarded = useCallback(
    async (key: string, work: () => Promise<void>, undoing?: ChangeBatch[]) => {
      setBusyId(key);
      setStuck(null);
      try {
        await work();
      } catch (e) {
        const refused = e instanceof ApiError && e.status === 409;
        const inline =
          !object &&
          undoing !== undefined &&
          refused &&
          !/already undone/i.test(e.message) &&
          laterChange(undoing, listed.current) !== null;
        if (inline) setStuck(key);
        failed(e, inline);
      } finally {
        setBusyId(null);
      }
    },
    [failed, object],
  );

  const undo = useCallback(
    (batch: ChangeBatch) =>
      guarded(batch.id, async () => {
        const result = demo
          ? await demoUndone(batch).then((r) => ({ batches: [r.batch], skipped: r.skipped }))
          : fromResponse(await postJson(`/api/changes/${batch.id}/undo`));
        finish(result, batch.id, `Undid ${batchSummary(batch, nameOf).what}`);
        await refresh();
      }, [batch]),
    [demo, demoUndone, finish, guarded, nameOf, refresh],
  );

  const redoWith = useCallback(
    (undoneBy: string, key: string, what: string) =>
      guarded(key, async () => {
        const undoer = batches.find((b) => b.id === undoneBy);
        const result = demo
          ? undoer
            ? await demoUndone(undoer).then((r) => ({ batches: [r.batch], skipped: r.skipped }))
            : { batches: [], skipped: [] }
          : fromResponse(await postJson(`/api/changes/${undoneBy}/undo`));
        finish(result, key, `Redid ${what}`);
        await refresh();
      }),
    [demo, batches, demoUndone, finish, guarded, refresh],
  );

  const redo = useCallback(
    (batch: ChangeBatch) =>
      batch.undoneBy
        ? redoWith(batch.undoneBy, batch.id, batchSummary(batch, nameOf).what)
        : Promise.resolve(),
    [redoWith, nameOf],
  );

  const redoGroup = useCallback(
    (group: ChangeGroup) =>
      group.undoneBy
        ? redoWith(group.undoneBy, groupId(group), groupSummary(group, nameOf).what)
        : Promise.resolve(),
    [redoWith, nameOf],
  );

  const undoGroup = useCallback(
    (group: ChangeGroup) =>
      guarded(
        groupId(group),
        async () => {
          const ids = group.batches.map((b) => b.id);
          undone.current += 1;
          const { skipped = [], ...made }: ChangeBatch & { skipped?: ChangeRow[] } = demo
            ? groupUndoBatch(group, `undo-${undone.current}`, `${today}${DEMO_CLOCK}`)
            : await postJson("/api/changes/group/undo", { ids });
          setBatches((current) => applyGroupUndo(current, ids, made));
          void syncWithServer();
          const message = `Undid ${groupSummary(group, nameOf).what}`;
          toast.show(skipped.length > 0 ? `${message}, ${skippedLabel(skipped.length)}` : message);
          await refresh();
        },
        group.batches,
      ),
    [demo, today, guarded, nameOf, refresh, toast, syncWithServer],
  );

  const undoSession = useCallback(
    (sessionId: string) =>
      guarded(sessionKey(sessionId), async () => {
        const result = demo
          ? await Promise.all(
              sessionPending(batches.filter((b) => b.sessionId === sessionId)).map(demoUndone),
            ).then((all) => ({
              batches: all.map((r) => r.batch),
              skipped: all.flatMap((r) => r.skipped),
            }))
          : await postJson<UndoResult>(`/api/changes/sessions/${sessionId}/undo`);
        finish(result, sessionKey(sessionId), "Undid session");
        await refresh();
      }),
    [demo, batches, demoUndone, finish, guarded, refresh],
  );

  const [runInFlight, setRunInFlight] = useState(false);
  const dismissRefusal = useCallback(() => setRefused(null), []);

  const askRun = useCallback(
    async (run: SyncRunView): Promise<number | null> => {
      if (demo) return 0;
      setRefused((old) => (old?.runId === run.id ? null : old));
      setRunInFlight(true);
      try {
        await getJson(`/api/plaid/runs/${run.id}/undo`);
        return 0;
      } catch (e) {
        const why = e instanceof ApiError ? (e.body as Partial<RunRefusal> | undefined) : null;
        if (why?.droppable) return why.edits ?? 0;
        if (why?.edits) setRefused({ ...(why as RunRefusal), runId: run.id });
        else toast.refuse(errorMessage(e));
        return null;
      } finally {
        setRunInFlight(false);
      }
    },
    [demo, toast],
  );

  const undoRun = useCallback(
    (run: SyncRunView, dropEdits?: number) =>
      guarded(sessionKey(run.id), async () => {
        setRunInFlight(true);
        try {
          if (demo) {
            const pending = batches.filter(
              (b) => b.sessionId === run.id && !b.undoes && b.undoneBy === undefined,
            );
            const all = await Promise.all(pending.map(demoUndone));
            setBatches((current) =>
              applyUndo(current, { batches: all.map((r) => r.batch), skipped: [] }),
            );
            await edit(
              (d) => ({
                ...d,
                plaidItems: d.plaidItems.map((i) =>
                  i.itemId === run.itemId ? { ...i, status: "paused" } : i,
                ),
              }),
              async () => {},
            );
            toast.show(runWords(run).done);
            return;
          }
          const { skipped = [], dropped } = await postJson<{
            skipped?: ChangeRow[];
            dropped?: number;
          }>(`/api/plaid/runs/${run.id}/undo`, dropEdits ? { dropEdits } : {});
          setRefused(null);
          load();
          await refresh();
          toast.show(
            [
              runWords(run).done,
              ...(dropped ? [`dropped ${dropped === 1 ? "1 edit" : `${dropped} edits`}`] : []),
              ...(skipped.length > 0 ? [skippedLabel(skipped.length)] : []),
            ].join(", "),
          );
        } catch (e) {
          const why = e instanceof ApiError ? (e.body as Partial<RunRefusal> | undefined) : null;
          if (why?.edits) return setRefused({ ...(why as RunRefusal), runId: run.id });
          setRefused(null);
          toast.refuse(errorMessage(e));
        } finally {
          setRunInFlight(false);
        }
      }),
    [demo, batches, demoUndone, guarded, edit, refresh, load, toast],
  );

  return {
    batches,
    hasMore: next !== null,
    status,
    busyId,
    skipped,
    nameOf,
    more,
    undo,
    undoGroup,
    undoSession,
    askRun,
    undoRun,
    refused,
    stuck,
    runInFlight,
    dismissRefusal,
    redo,
    redoGroup,
    retry: load,
  };
};
