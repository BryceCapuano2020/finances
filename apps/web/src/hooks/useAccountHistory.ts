import type { DatedBalance } from "@finances/core";
import { addDays } from "@finances/core";
import { SPARK_DAYS } from "@finances/views/account-data";
import { useCallback, useEffect, useState } from "react";
import { getJson } from "../api.ts";
import { useRouteReady } from "../components/RouteStage.tsx";
import { useData } from "../data.tsx";
import { useBankRows } from "../lib/listEdits.ts";
import { inBackground } from "../telemetry/index.ts";

export { SPARK_DAYS };

type AccountHistoryStatus = "loading" | "ready" | "failed";

export interface AccountHistory {
  rows: DatedBalance[];
  status: AccountHistoryStatus;
  retry: () => void;
}

export const useAccountHistory = (days = SPARK_DAYS, background = false): AccountHistory => {
  const { demo, today } = useData();
  const [rows, setRows] = useState<DatedBalance[]>([]);
  const [status, setStatus] = useState<AccountHistoryStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  const from = addDays(today, -days);
  const path = `/api/account-history?from=${from}&to=${today}`;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt restarts the load
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    const load = demo
      ? import("../fixtures.ts").then((f) => f.demoAccountHistory(from, today))
      : background
        ? inBackground(() => getJson<DatedBalance[]>(path))
        : getJson<DatedBalance[]>(path);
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
  }, [demo, from, today, path, background, attempt]);

  useBankRows(
    useCallback(() => {
      if (demo) return;
      getJson<DatedBalance[]>(path).then(
        (result) => {
          setRows(result);
          setStatus("ready");
        },
        () => {},
      );
    }, [demo, path]),
  );

  useRouteReady(status !== "loading");
  return { rows, status, retry };
};
