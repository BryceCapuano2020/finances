import {
  type ChangeBatch,
  type ChangeGroup,
  type ChangeRow,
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
} from "../lib/activity.ts";
import type { SyncRunView } from "../lib/syncRuns.ts";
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
const CHANGED_SINCE = "That item changed since. Nothing was undone.";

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
  const [skipped, setSkipped] = useState<Record<string, number>>({});
  const loadingMore = useRef(false);
  const undone = useRef(0);
  const nameOf = useMemo(() => nameLookup(snapshot.categories), [snapshot.categories]);

  const load = useCallback(() => {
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
        setBatches(page.batches ?? []);
        setNext(page.next ?? null);
        setStatus("ready");
      },
      () => setStatus("failed"),
    );
  }, [demo, connection, object]);

  useEffect(load, [load]);
  useRouteReady(status !== "loading");

  const more = useCallback(async () => {
    if (!next || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const page = await fetchPage(next, connection, object);
      setBatches((current) => [...current, ...page.batches]);
      setNext(page.next ?? null);
    } catch (e) {
      toast.show(errorMessage(e));
    } finally {
      loadingMore.current = false;
    }
  }, [next, connection, object, toast]);

  const syncWithServer = useCallback(async () => {
    if (demo) return;
    try {
      const page = await fetchPage(null, connection, object);
      setBatches(page.batches ?? []);
      setNext(page.next ?? null);
    } catch {
      return;
    }
  }, [demo, connection, object]);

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
    (e: unknown) =>
      toast.show(e instanceof ApiError && e.status === 409 ? CHANGED_SINCE : errorMessage(e)),
    [toast],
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
    async (key: string, work: () => Promise<void>) => {
      setBusyId(key);
      try {
        await work();
      } catch (e) {
        failed(e);
      } finally {
        setBusyId(null);
      }
    },
    [failed],
  );

  const undo = useCallback(
    (batch: ChangeBatch) =>
      guarded(batch.id, async () => {
        const result = demo
          ? await demoUndone(batch).then((r) => ({ batches: [r.batch], skipped: r.skipped }))
          : fromResponse(await postJson(`/api/changes/${batch.id}/undo`));
        finish(result, batch.id, `Undid ${batchSummary(batch, nameOf).what}`);
        if (object && !demo) await refresh();
      }),
    [demo, object, demoUndone, finish, guarded, nameOf, refresh],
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
        if (object && !demo) await refresh();
      }),
    [demo, batches, object, demoUndone, finish, guarded, refresh],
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
      guarded(groupId(group), async () => {
        const ids = group.batches.map((b) => b.id);
        undone.current += 1;
        const { skipped = [], ...made }: ChangeBatch & { skipped?: ChangeRow[] } = demo
          ? groupUndoBatch(group, `undo-${undone.current}`, `${today}${DEMO_CLOCK}`)
          : await postJson("/api/changes/group/undo", { ids });
        setBatches((current) => applyGroupUndo(current, ids, made));
        void syncWithServer();
        const message = `Undid ${groupSummary(group, nameOf).what}`;
        toast.show(skipped.length > 0 ? `${message}, ${skippedLabel(skipped.length)}` : message);
        if (object && !demo) await refresh();
      }),
    [demo, today, object, guarded, nameOf, refresh, toast, syncWithServer],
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
      }),
    [demo, batches, demoUndone, finish, guarded],
  );

  const undoRun = useCallback(
    (run: SyncRunView) =>
      guarded(sessionKey(run.id), async () => {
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
            toast.show(`Undid sync for ${run.bank}`);
            return;
          }
          const { skipped = [] } = await postJson<{ skipped?: ChangeRow[] }>(
            `/api/plaid/runs/${run.id}/undo`,
          );
          load();
          await refresh();
          toast.show(
            skipped.length > 0
              ? `Undid sync for ${run.bank}, ${skippedLabel(skipped.length)}`
              : `Undid sync for ${run.bank}`,
          );
        } catch (e) {
          toast.show(errorMessage(e));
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
    undoRun,
    redo,
    redoGroup,
    retry: load,
  };
};
