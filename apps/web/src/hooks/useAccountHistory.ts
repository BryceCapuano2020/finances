import type { DatedBalance } from "@finances/core";
import { addDays } from "@finances/core";
import { useEffect, useState } from "react";
import { getJson } from "../api.ts";
import { useRouteReady } from "../components/RouteStage.tsx";
import { useData } from "../data.tsx";

const SPARK_DAYS = 90;

export const useAccountHistory = (days = SPARK_DAYS): DatedBalance[] => {
  const { demo, today } = useData();
  const [rows, setRows] = useState<DatedBalance[]>([]);
  const [loaded, setLoaded] = useState(false);
  const from = addDays(today, -days);

  useEffect(() => {
    let cancelled = false;
    const load = demo
      ? import("../fixtures.ts").then((f) => f.demoAccountHistory(from, today))
      : getJson<DatedBalance[]>(`/api/account-history?from=${from}&to=${today}`);
    load.then(
      (result) => {
        if (cancelled) return;
        setRows(result);
        setLoaded(true);
      },
      () => {
        if (cancelled) return;
        setRows([]);
        setLoaded(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [demo, from, today]);

  useRouteReady(loaded);
  return rows;
};
