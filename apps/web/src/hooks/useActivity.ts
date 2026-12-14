import type { ChangeBatch } from "@finances/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, errorMessage, getJson, postJson } from "../api.ts";
import { useToast } from "../components/Toast.tsx";
import { useData } from "../data.tsx";
import { batchSummary, demoUndo, markUndone, nameLookup } from "../lib/activity.ts";

interface Page {
  batches: ChangeBatch[];
  next: string | null;
}

export type ActivityStatus = "loading" | "ready" | "failed";

const PAGE_SIZE = 50;
const DEMO_CLOCK = "T15:30:00Z";
const CHANGED_SINCE = "That item changed since. Nothing was undone.";

const fetchPage = (cursor: string | null): Promise<Page> =>
  getJson<Page>(`/api/changes?limit=${PAGE_SIZE}${cursor ? `&before=${cursor}` : ""}`);

const demoPage = async (): Promise<Page> => ({
  batches: (await import("../fixtureChanges.ts")).demoChanges(),
  next: null,
});

export const useActivity = () => {
  const { demo, snapshot, today } = useData();
  const toast = useToast();
  const [batches, setBatches] = useState<ChangeBatch[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [status, setStatus] = useState<ActivityStatus>("loading");
  const [busyId, setBusyId] = useState<string | null>(null);
  const loadingMore = useRef(false);
  const undone = useRef(0);
  const nameOf = useMemo(() => nameLookup(snapshot.categories), [snapshot.categories]);

  const load = useCallback(() => {
    setStatus("loading");
    (demo ? demoPage() : fetchPage(null)).then(
      (page) => {
        setBatches(page.batches);
        setNext(page.next);
        setStatus("ready");
      },
      () => setStatus("failed"),
    );
  }, [demo]);

  useEffect(load, [load]);

  const more = useCallback(async () => {
    if (!next || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const page = await fetchPage(next);
      setBatches((current) => [...current, ...page.batches]);
      setNext(page.next);
    } catch (e) {
      toast.show(errorMessage(e));
    } finally {
      loadingMore.current = false;
    }
  }, [next, toast]);

  const undo = useCallback(
    async (batch: ChangeBatch) => {
      setBusyId(batch.id);
      undone.current += 1;
      try {
        const made = demo
          ? demoUndo(batch, `undo-${undone.current}`, `${today}${DEMO_CLOCK}`)
          : await postJson<ChangeBatch>(`/api/changes/${batch.id}/undo`);
        setBatches((current) => [made, ...markUndone(current, batch.id, made.id)]);
        toast.show(`Undid ${batchSummary(batch, nameOf).what}`);
      } catch (e) {
        toast.show(e instanceof ApiError && e.status === 409 ? CHANGED_SINCE : errorMessage(e));
      } finally {
        setBusyId(null);
      }
    },
    [demo, today, nameOf, toast],
  );

  return { batches, hasMore: next !== null, status, busyId, nameOf, more, undo, retry: load };
};
