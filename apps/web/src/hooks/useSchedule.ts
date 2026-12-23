import { monthOf, type ScheduleView } from "@finances/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "../api.ts";
import { useToast } from "../components/Toast.tsx";
import { useData } from "../data.tsx";
import { useBankRows } from "../lib/listEdits.ts";
import { coreSnapshot } from "../lib/merchant.ts";
import { liveSchedule, type ScheduleClient } from "../lib/scheduleClient.ts";

export type ScheduleStatus = "loading" | "ready" | "failed";

export type ScheduleWrite = (
  send: (client: ScheduleClient) => Promise<string>,
  done: string,
) => Promise<void>;

const focusRow = (id: string | undefined) => {
  const active = document.activeElement;
  if (active && !active.matches("body, main, :disabled")) return;
  const row = id ? document.querySelector(`[data-entry="${CSS.escape(id)}"]`) : null;
  const target =
    row?.querySelector<HTMLElement>("button") ?? document.querySelector<HTMLElement>("main h1");
  target?.focus({ preventScroll: true });
};

export const useSchedule = () => {
  const { demo, snapshot, today, refresh, editSnapshot } = useData();
  const source = demo ? snapshot : null;
  const toast = useToast();
  const [view, setView] = useState<ScheduleView | null>(null);
  const [status, setStatus] = useState<ScheduleStatus>("loading");
  const [busy, setBusy] = useState(false);
  const [returnTo, setReturnTo] = useState<{ id: string | undefined } | null>(null);
  const latest = useRef(0);
  const pending = useRef(Promise.resolve());

  const client = useCallback(async (): Promise<ScheduleClient> => {
    if (!source) return liveSchedule(monthOf(today));
    const { demoSchedule } = await import("../fixtureSchedule.ts");
    return demoSchedule(coreSnapshot(source), (change) =>
      editSnapshot(
        (s) => change(coreSnapshot(s)) as unknown as typeof s,
        async () => {},
      ),
    );
  }, [source, today, editSnapshot]);

  const load = useCallback(
    (using?: ScheduleClient): Promise<void> => {
      const request = ++latest.current;
      const run = async () => {
        try {
          const next = await (using ?? (await client())).load();
          if (request !== latest.current) return pending.current;
          setView(next);
          setStatus("ready");
        } catch {
          if (request === latest.current) setStatus("failed");
        }
      };
      pending.current = run();
      return pending.current;
    },
    [client],
  );

  useEffect(() => {
    void load();
  }, [load]);
  useBankRows(useCallback(() => void load(), [load]));

  useEffect(() => {
    if (!returnTo || busy) return;
    const frame = requestAnimationFrame(() => {
      focusRow(returnTo.id);
      setReturnTo(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [returnTo, busy]);

  const reread = async (used: ScheduleClient) => {
    void refresh().catch(() => {});
    await load(used);
  };

  const refocus = useCallback((id?: string) => setReturnTo({ id }), []);

  const undo = async (changeId: string) => {
    const used = await client();
    try {
      const skipped = await used.undo(changeId);
      if (skipped.length) toast.refuse(`Skipped ${skipped.join(", ")}, changed since`);
    } catch (e) {
      toast.refuse(errorMessage(e));
    }
    await reread(used);
  };

  const write: ScheduleWrite = async (send, done) => {
    setBusy(true);
    try {
      const used = await client();
      const changeId = await send(used);
      toast.show(done, { label: "Undo", run: () => undo(changeId) });
      await reread(used);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) await load();
      throw e;
    } finally {
      setBusy(false);
    }
  };

  return { view, status, busy, write, refocus, retry: () => load() };
};
