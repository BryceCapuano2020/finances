import { monthOf, type ScheduleView } from "@finances/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "../api.ts";
import { useToast } from "../components/Toast.tsx";
import { useData } from "../data.tsx";
import { coreTransactions } from "../lib/merchant.ts";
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
  const { demo, snapshot, today, refresh } = useData();
  const toast = useToast();
  const [view, setView] = useState<ScheduleView | null>(null);
  const [status, setStatus] = useState<ScheduleStatus>("loading");
  const [busy, setBusy] = useState(false);
  const [returnTo, setReturnTo] = useState<{ id: string | undefined } | null>(null);
  const latest = useRef(0);
  const transactions = useRef(snapshot.transactions);
  transactions.current = snapshot.transactions;

  const client = useCallback(async (): Promise<ScheduleClient> => {
    if (!demo) return liveSchedule(monthOf(today));
    const { demoSchedule } = await import("../fixtureSchedule.ts");
    return demoSchedule(() => coreTransactions(transactions.current));
  }, [demo, today]);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const next = await (await client()).load();
      if (request !== latest.current) return;
      setView(next);
      setStatus("ready");
    } catch {
      if (request === latest.current) setStatus("failed");
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!returnTo || busy) return;
    const frame = requestAnimationFrame(() => {
      focusRow(returnTo.id);
      setReturnTo(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [returnTo, busy]);

  const reread = async () => {
    void refresh().catch(() => {});
    await load();
  };

  const refocus = useCallback((id?: string) => setReturnTo({ id }), []);

  const undo = async (changeId: string) => {
    try {
      const skipped = await (await client()).undo(changeId);
      if (skipped.length) toast.show(`Skipped ${skipped.join(", ")}, changed since`);
    } catch (e) {
      toast.show(errorMessage(e));
    }
    await reread();
  };

  const write: ScheduleWrite = async (send, done) => {
    setBusy(true);
    try {
      const changeId = await send(await client());
      toast.show(done, { label: "Undo", run: () => undo(changeId) });
      await reread();
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) await load();
      throw e;
    } finally {
      setBusy(false);
    }
  };

  return { view, status, busy, write, refocus, retry: load };
};
