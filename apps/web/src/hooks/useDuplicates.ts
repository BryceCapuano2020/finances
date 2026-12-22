import {
  type ChangeRow,
  type DuplicateRef,
  type Duplicates,
  duplicatesView,
  withoutDuplicates,
} from "@finances/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, errorMessage, getJson, postJson } from "../api.ts";
import { useToast } from "../components/Toast.tsx";
import { useData } from "../data.tsx";
import { viewOptions } from "../lib/format.ts";

export type DuplicatesStatus = "loading" | "ready" | "failed";

const demoMerged = new Set<string>();

const fetchDuplicates = async (demo: boolean): Promise<Duplicates> => {
  if (demo) {
    const { demoDuplicates } = await import("../fixtureDuplicates.ts");
    return withoutDuplicates(demoDuplicates(), demoMerged);
  }
  const found = await getJson<Duplicates>("/api/duplicates");
  if (!Array.isArray(found?.groups)) throw new Error("Unexpected answer");
  return found;
};

const merged = (count: number) => `Merged ${count} ${count === 1 ? "duplicate" : "duplicates"}`;

export const useDuplicates = () => {
  const { demo, refresh } = useData();
  const toast = useToast();
  const [found, setFound] = useState<Duplicates | null>(null);
  const [status, setStatus] = useState<DuplicatesStatus>("loading");
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const next = await fetchDuplicates(demo);
      if (request !== latest.current) return;
      setFound(next);
      setStatus("ready");
    } catch {
      if (request === latest.current) setStatus((s) => (s === "ready" ? s : "failed"));
    }
  }, [demo]);

  useEffect(() => {
    void load();
  }, [load]);

  const reload = useCallback(async () => {
    await Promise.all([load(), refresh().catch(() => {})]);
  }, [load, refresh]);

  const undo = async (changeId: string | null, refs: DuplicateRef[]) => {
    try {
      if (demo) for (const ref of refs) demoMerged.delete(ref.removeId);
      else {
        const { skipped = [] } = await postJson<{ skipped?: ChangeRow[] }>(
          `/api/changes/${changeId}/undo`,
        );
        const names = [...new Set(skipped.map((row) => row.label ?? row.entityId))];
        if (names.length) toast.show(`Skipped ${names.join(", ")}, changed since`);
      }
    } catch (e) {
      toast.show(errorMessage(e));
    }
    await reload();
  };

  const merge = async (refs: DuplicateRef[]) => {
    setBusy(true);
    try {
      const gone = new Set(refs.map((r) => r.removeId));
      let changeId: string | null = null;
      if (demo) for (const id of gone) demoMerged.add(id);
      else
        ({ changeId } = await postJson<{ changeId: string | null }>("/api/duplicates/merge", {
          pairs: refs,
        }));
      latest.current += 1;
      setFound((current) => current && withoutDuplicates(current, gone));
      toast.show(merged(refs.length), { label: "Undo", run: () => undo(changeId, refs) });
      await reload();
    } catch (e) {
      toast.show(errorMessage(e));
      if (e instanceof ApiError && e.status === 409) await reload();
    } finally {
      setBusy(false);
    }
  };

  const view = useMemo(() => (found ? duplicatesView(found, viewOptions().whole) : null), [found]);

  return { view, status, busy, merge, retry: load };
};
