import type { DatedBalance } from "@finances/core";
import { addDays } from "@finances/core";
import { useCallback, useEffect, useState } from "react";
import { getJson } from "../api.ts";
import { useRouteReady } from "../components/RouteStage.tsx";
import { useData } from "../data.tsx";

const SPARK_DAYS = 90;

type AccountHistoryStatus = "loading" | "ready" | "failed";

export interface AccountHistory {
  rows: DatedBalance[];
  status: AccountHistoryStatus;
  retry: () => void;
}

export const useAccountHistory = (days = SPARK_DAYS): AccountHistory => {
  const { demo, today } = useData();
  const [rows, setRows] = useState<DatedBalance[]>([]);
  const [status, setStatus] = useState<AccountHistoryStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  const from = addDays(today, -days);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt restarts the load
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    const load = demo
      ? import("../fixtures.ts").then((f) => f.demoAccountHistory(from, today))
      : getJson<DatedBalance[]>(`/api/account-history?from=${from}&to=${today}`);
    load.then(
      (result) => {
        if (cancelled) return;
        setRows(result);
        setStatus("ready");
      },
      () => {
        if (cancelled) return;
        setRows([]);
        setStatus("failed");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [demo, from, today, attempt]);

  useRouteReady(status !== "loading");
  return { rows, status, retry };
};
